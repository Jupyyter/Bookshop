import { usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// The browser side of Better Auth: functions like authClient.signIn.email() that call /api/auth/*.
// Going through those URLs (instead of a Server Action) is what applies Better Auth's rate limits.
// The username plugin adds authClient.signIn.username() and the username field at sign-up.
export const authClient = createAuthClient({ plugins: [usernameClient()] });
