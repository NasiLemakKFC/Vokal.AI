import { NextResponse, connection } from "next/server";
import { LOCAL_USER, getCurrentUser, isAuthEnabled } from "@/lib/auth";

export async function GET() {
  await connection();
  try {
    if (!isAuthEnabled()) {
      return NextResponse.json(
        { user: LOCAL_USER, authEnabled: false },
        { status: 200 }
      );
    }

    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { user: null, authEnabled: true },
        { status: 401 }
      );
    }
    return NextResponse.json({ user, authEnabled: true }, { status: 200 });
  } catch (err) {
    console.error("[auth/me]", err);
    return NextResponse.json(
      { user: null, authEnabled: isAuthEnabled(), error: "Failed to verify session." },
      { status: 500 }
    );
  }
}
