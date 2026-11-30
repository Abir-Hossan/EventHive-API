# EventHive technical interview

## How does JWT authentication work?

When a user signs up, Zod validates the request body. The auth service hashes the password with bcrypt using ten salt rounds and saves the hash through the repository. PostgreSQL enforces a unique email even if two signup requests race. The controller returns the new profile using a query that selects only public fields.

At login, the repository looks up the normalized email using a bound SQL parameter. The service uses bcrypt to compare the password with the stored hash. For an unknown email, it still performs a comparison against a fixed dummy hash. The API returns the same 401 message for both wrong passwords and unknown emails. That keeps the login response from directly revealing which account exists.

For a successful login, the service signs an HS256 token with JWT_SECRET. The application payload contains the account ID and role, and jsonwebtoken adds timestamps, including an expiration based on JWT_EXPIRES_IN. The default is seven days. The login response contains the token and an account summary.

On a protected route, the authentication middleware reads the Authorization header. The assignment accepts the raw token as well as the Bearer format. The middleware verifies the signature, restricts verification to HS256, checks expiration, and parses the decoded ID and role. A missing, invalid, or expired credential produces a 401. After verification, the middleware writes the account ID and role to req.user so later layers can use a typed principal. The database remains responsible for fetching the current event and booking records. Signing the token protects the integrity of the claims, so fields such as user IDs supplied in a request body have no authority.

## How does role-based authorization work?

The public event listing and detail routes register without authentication middleware, as do signup and login. Creating an event runs authentication first and then organizer role middleware. Updating and deleting an event authenticate the caller at the route and check their role and ownership in the service after confirming the event exists.

Ownership is a second check with a different purpose. Two users can both be organizers while owning different events. The event service finds and locks the requested event, returns 404 if it is absent, then checks for the organizer role and compares organizer_id from PostgreSQL with the authenticated account ID. If they differ, it returns 403. Event creation gets organizer_id directly from req.user, and its validation schema rejects a client-supplied organizer_id.

The booking routes accept either authenticated role. An organizer can reserve tickets for another organizer's event, while the service rejects reservations for the caller's own event. The booking history query filters by the ID from req.user. Cancellation fetches the booking, checks attendee_id against the caller's ID, and checks the booking again under the event and booking locks before changing its status. This preserves ownership and protects inventory when concurrent requests arrive.

I would distinguish 401 for a failed authentication check, 403 for valid credentials with insufficient role or ownership, and 404 for a missing resource. I would also point out that the brief explicitly allows public signup as an organizer, so organizer status does not confer administrator rights. The organizing privileges are limited to the resource rules implemented in the event service.
