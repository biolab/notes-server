import { loadRedirections } from "@/utils/redirections";
import { NextResponse } from "next/server";

export function GET() {
  loadRedirections();
  return NextResponse.json({ message: "OK" }, { status: 200 });
}
