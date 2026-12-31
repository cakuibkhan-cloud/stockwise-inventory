import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";

const EMAIL_DOMAIN = "stockwise-login.example.com";

const allowedRoles = [
  "administrator",
  "stock_operator",
  "viewer",
];

function response(message: string, status = 200, extra = {}) {
  return Response.json({ message, ...extra }, { status });
}

function normalizeUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const username = value.trim().toLowerCase();

  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    return null;
  }

  return username;
}

function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8;
}

function validUserId(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export default {
  fetch: withSupabase({ auth: ["user"] }, async (req, ctx) => {
    try {
      if (req.method !== "POST") {
        return response("Only POST requests are allowed.", 405);
      }

      const userId = ctx.userClaims?.id;

      if (!userId) {
        return response("Authentication required.", 401);
      }

            // Only active Administrators may manage users.
      const { data: caller, error: callerError } =
        await ctx.supabaseAdmin
          .from("stockwise_user_roles")
          .select("role, is_active")
          .eq("user_id", userId)
          .maybeSingle();

      // Distinguish database errors from genuine permission failures.
      if (callerError) {
        console.error("Administrator role lookup failed:", {
          userId,
          code: callerError.code,
          message: callerError.message,
        });

        return response(
          `Administrator role lookup failed: ${callerError.message}`,
          500
        );
      }

      if (!caller) {
        return response(
          "No administrator role record found for the signed-in user.",
          403
        );
      }

      if (
        caller.role !== "administrator" ||
        caller.is_active !== true
      ) {
        return response(
          `Administrator access denied. Role: ${caller.role}, Active: ${caller.is_active}.`,
          403
        );
      }

      let body;

      try {
        body = await req.json();
      } catch {
        return response("Invalid JSON request.", 400);
      }

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return response("Invalid request body.", 400);
      }

      const action = body.action;

      // LIST USERS
      if (action === "list") {
        const { data, error } = await ctx.supabaseAdmin
          .from("stockwise_user_roles")
          .select("user_id, username, role, is_active, created_at")
          .order("created_at", { ascending: true });

        if (error) throw error;

        return response("Users loaded.", 200, {
          users: data,
        });
      }

      // CREATE USER
      if (action === "create") {
        const username = normalizeUsername(body.username);
        const password = body.password;
        const role = body.role;

        if (!username) {
          return response(
            "Username must be 3–30 characters using letters, numbers, dots, underscores or hyphens.",
            400
          );
        }

        if (!validPassword(password)) {
          return response("Password must contain at least 8 characters.", 400);
        }

        if (!allowedRoles.includes(role)) {
          return response("Invalid role.", 400);
        }

        const { data: existing, error: lookupError } =
          await ctx.supabaseAdmin
            .from("stockwise_user_roles")
            .select("user_id")
            .eq("username", username)
            .maybeSingle();

        if (lookupError) throw lookupError;

        if (existing) {
          return response("That username is already taken.", 409);
        }

        const email = `${username}@${EMAIL_DOMAIN}`;

        const { data: created, error: createError } =
          await ctx.supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { username },
          });

        if (createError) throw createError;

        const { error: roleError } = await ctx.supabaseAdmin
          .from("stockwise_user_roles")
          .insert({
            user_id: created.user.id,
            username,
            role,
            is_active: true,
          });

        if (roleError) {
          await ctx.supabaseAdmin.auth.admin.deleteUser(created.user.id);
          throw roleError;
        }

        return response("User created successfully.", 201);
      }

      // ALL OTHER ACTIONS REQUIRE A VALID TARGET USER ID.
      const targetId = body.user_id;

      if (!validUserId(targetId)) {
        return response("A valid user ID is required.", 400);
      }

      if (targetId === userId) {
        return response(
          "You cannot modify or delete your own administrator account here.",
          400
        );
      }

      const { data: target, error: targetError } =
        await ctx.supabaseAdmin
          .from("stockwise_user_roles")
          .select("user_id, username, role, is_active")
          .eq("user_id", targetId)
          .maybeSingle();

      if (targetError) throw targetError;

      if (!target) {
        return response("User not found.", 404);
      }

      // Protect the last active Administrator.
      async function isLastActiveAdmin() {
        if (target.role !== "administrator" || !target.is_active) {
          return false;
        }

        const { count, error } = await ctx.supabaseAdmin
          .from("stockwise_user_roles")
          .select("*", { count: "exact", head: true })
          .eq("role", "administrator")
          .eq("is_active", true);

        if (error) throw error;

        return (count ?? 0) <= 1;
      }

      // CHANGE USERNAME OR ROLE
      if (action === "update") {
        const updates: Record<string, unknown> = {};

        let newUsername: string | null = null;

        if (body.role !== undefined) {
          if (!allowedRoles.includes(body.role)) {
            return response("Invalid role.", 400);
          }

          if (
            target.role === "administrator" &&
            body.role !== "administrator" &&
            await isLastActiveAdmin()
          ) {
            return response(
              "You cannot remove the last active administrator.",
              400
            );
          }

          updates.role = body.role;
        }

        if (body.username !== undefined) {
          newUsername = normalizeUsername(body.username);

          if (!newUsername) {
            return response("Invalid username.", 400);
          }

          const { data: duplicate, error: duplicateError } =
            await ctx.supabaseAdmin
              .from("stockwise_user_roles")
              .select("user_id")
              .eq("username", newUsername)
              .neq("user_id", targetId)
              .maybeSingle();

          if (duplicateError) throw duplicateError;

          if (duplicate) {
            return response("That username is already taken.", 409);
          }

          updates.username = newUsername;
        }

        if (Object.keys(updates).length === 0) {
          return response("No changes supplied.", 400);
        }

        // Update the database first.
        const { error: databaseError } = await ctx.supabaseAdmin
          .from("stockwise_user_roles")
          .update(updates)
          .eq("user_id", targetId);

        if (databaseError) throw databaseError;

        // Update the Auth login email if the username changed.
        if (newUsername !== null) {
          const { error: authError } =
            await ctx.supabaseAdmin.auth.admin.updateUserById(targetId, {
              email: `${newUsername}@${EMAIL_DOMAIN}`,
              email_confirm: true,
              user_metadata: { username: newUsername },
            });

          if (authError) {
            // Attempt to restore the previous database values.
            const rollback: Record<string, unknown> = {};

            if (newUsername !== target.username) {
              rollback.username = target.username;
            }

            if (updates.role !== undefined) {
              rollback.role = target.role;
            }

            const { error: rollbackError } = await ctx.supabaseAdmin
              .from("stockwise_user_roles")
              .update(rollback)
              .eq("user_id", targetId);

            if (rollbackError) {
              console.error("Username update rollback failed:", rollbackError);
            }

            throw authError;
          }
        }

        return response("User updated successfully.");
      }

      // RESET PASSWORD
      if (action === "reset_password") {
        if (!validPassword(body.password)) {
          return response("Password must contain at least 8 characters.", 400);
        }

        const { error } = await ctx.supabaseAdmin.auth.admin
          .updateUserById(targetId, { password: body.password });

        if (error) throw error;

        return response("Password reset successfully.");
      }

      // ACTIVATE OR DEACTIVATE USER
      if (action === "set_active") {
        if (typeof body.is_active !== "boolean") {
          return response("is_active must be true or false.", 400);
        }

        if (
          !body.is_active &&
          target.role === "administrator" &&
          await isLastActiveAdmin()
        ) {
          return response(
            "You cannot deactivate the last active administrator.",
            400
          );
        }

        const { error } = await ctx.supabaseAdmin
          .from("stockwise_user_roles")
          .update({ is_active: body.is_active })
          .eq("user_id", targetId);

        if (error) throw error;

        return response(
          body.is_active ? "User activated." : "User deactivated."
        );
      }

      // DELETE USER
      if (action === "delete") {
        if (await isLastActiveAdmin()) {
          return response(
            "You cannot delete the last active administrator.",
            400
          );
        }

        const { error } = await ctx.supabaseAdmin.auth.admin
          .deleteUser(targetId);

        if (error) throw error;

        return response("User deleted successfully.");
      }

      return response("Unknown action.", 400);

    } catch (error) {
      console.error("StockWise user management error:", error);

      return response(
        error instanceof Error
          ? error.message
          : "An unexpected server error occurred.",
        500
      );
    }
  }),
};
