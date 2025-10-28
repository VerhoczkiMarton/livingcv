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
  console.log("Handling /api/webhooks/clerk POST request")
  const payload = await req.json();
  console.log("POST /api/webhooks/clerk - Request payload:", JSON.stringify(payload, null, 2));
  const headersList = await headers();
  console.log("POST /api/webhooks/clerk - Request headers:");
  headersList.forEach((value, key) => console.log(`  ${key}: ${value}`));
  const heads = {
    "svix-id": headersList.get("svix-id") || "",
    "svix-timestamp": headersList.get("svix-timestamp") || "",
    "svix-signature": headersList.get("svix-signature") || "",
  };

  const wh = new Webhook(process.env.CLERK_WEBHOOK_SECRET || "");
  const evt = wh.verify(JSON.stringify(payload), heads) as ClerkWebhookEvent;

  console.log("POST /api/webhooks/clerk - Received event:", JSON.stringify(evt, null, 2));
  if (evt.type === "user.created") {
    console.log(`POST /api/webhooks/clerk - Received event is user.created`)
    const { id, email_addresses, first_name, last_name } = evt.data;
    const email = email_addresses?.[0]?.email_address || "";
    const name = `${first_name || ""} ${last_name || ""}`.trim();

    console.log(`POST /api/webhooks/clerk - Creating user record in Supabase with: id: ${id}, email: ${email}, name: ${name}`)
    const result = await supabase.from("users").insert({
      id,
      email,
      name,
    });

    console.log("POST /api/webhooks/clerk - Supabase insert operation complete. Result:", result);

    if (result.error) {
      console.error("POST /api/webhooks/clerk - Supabase insert error:", result.error);
    } else {
      console.log("POST /api/webhooks/clerk - Supabase user inserted successfully:", result.data);
    }
  }

  return new Response("Webhook processed", { status: 200 });
}