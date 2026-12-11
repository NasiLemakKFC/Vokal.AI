import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
  getCurrentUser,
  hashPassword,
  isAuthEnabled,
  verifyPassword,
} from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { DEMO_EMAIL } from "@/app/api/auth/demo/route";

interface UserDoc {
  _id: ObjectId;
  name: string;
  email: string;
  passwordHash: string;
}

export async function PATCH(request: Request) {
  if (!isAuthEnabled()) {
    return NextResponse.json(
      { error: "Authentication is currently disabled." },
      { status: 403 }
    );
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.email.toLowerCase() === DEMO_EMAIL) {
    return NextResponse.json(
      { error: "Account details cannot be changed on the shared demo account." },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`account:${user.id}`, 10, 10 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    currentPassword?: unknown;
    newPassword?: unknown;
  } | null;

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const name =
    typeof body.name === "string" ? body.name.trim().slice(0, 80) : undefined;
  const currentPassword =
    typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword =
    typeof body.newPassword === "string" ? body.newPassword : "";

  const wantsPasswordChange = Boolean(currentPassword || newPassword);

  if (name !== undefined && name.length < 2) {
    return NextResponse.json(
      { error: "Display name must be at least 2 characters." },
      { status: 400 }
    );
  }

  if (wantsPasswordChange) {
    if (!currentPassword) {
      return NextResponse.json(
        { error: "Enter your current password to set a new password." },
        { status: 400 }
      );
    }
    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters." },
        { status: 400 }
      );
    }
  }

  try {
    const db = await getDb();
    const users = db.collection<UserDoc>("users");
    const doc = await users.findOne({ _id: new ObjectId(user.id) });
    if (!doc) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const updateFields: Partial<UserDoc> = {};
    if (name !== undefined && name !== doc.name) {
      updateFields.name = name;
    }

    if (wantsPasswordChange) {
      if (!verifyPassword(currentPassword, doc.passwordHash)) {
        return NextResponse.json(
          { error: "Current password is incorrect." },
          { status: 401 }
        );
      }
      updateFields.passwordHash = hashPassword(newPassword);
    }

    if (Object.keys(updateFields).length > 0) {
      await users.updateOne(
        { _id: doc._id },
        { $set: updateFields }
      );
    }

    return NextResponse.json(
      {
        user: {
          id: doc._id.toString(),
          name: updateFields.name ?? doc.name,
          email: doc.email,
        },
        passwordUpdated: Boolean(updateFields.passwordHash),
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("[auth/account/PATCH]", err);
    return NextResponse.json(
      { error: "Failed to update account settings." },
      { status: 500 }
    );
  }
}
