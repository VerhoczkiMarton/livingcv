import { Webhook } from "svix";
import { headers } from "next/headers";
import { supabase } from "@/lib/supabase";

interface ClerkWebhookEvent {
  type: string;
  data: {
    id: string;
    email_addresses: { email_address: string }[];
    first_name?: string;
    last_name?: string;
  };
}

export async function POST(req: Request) {
  const payload = await req.json();
  const headersList = await headers();
  const heads = {
    "svix-id": headersList.get("svix-id") || "",
    "svix-timestamp": headersList.get("svix-timestamp") || "",
    "svix-signature": headersList.get("svix-signature") || "",
  };

  const wh = new Webhook(process.env.CLERK_WEBHOOK_SECRET || "");
  const evt = wh.verify(JSON.stringify(payload), heads) as ClerkWebhookEvent;

  if (evt.type === "user.created") {
    const { id, email_addresses, first_name, last_name } = evt.data;
    const email = email_addresses?.[0]?.email_address || "";
    const name = `${first_name || ""} ${last_name || ""}`.trim();

    await supabase.from("users").insert({
      id,
      email,
      name,
    });
  }

  return new Response("Webhook processed", { status: 200 });
}