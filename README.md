# Complete E2E SaaS Setup Guide: From Zero to Production-Ready Hello World

This guide walks you through setting up a fully functional SaaS application with authentication, database, payments, and deployment—all ready for your business logic implementation.

**Estimated time: 45-60 minutes**

---

## Phase 1: Project Foundation (10 minutes)

### Step 1.1: Create Next.js Project

```bash
npx create-next-app@latest my-saas --ts --tailwind --eslint --app
cd my-saas
```

When prompted, choose:
- Use recommended defaults? **Yes** (TypeScript, ESLint, Tailwind CSS, App Router, Turbopack)

This gives you a production-ready Next.js 15 setup with TypeScript, Tailwind CSS, and modern App Router.

### Step 1.2: Initialize Git & Push to GitHub

```bash
git add .
git commit -m "Initial commit"
```

Go to GitHub and create a new repository called `my-saas`. Then:

```bash
git remote add origin https://github.com/YOUR_USERNAME/my-saas.git
git branch -M main
git push -u origin main
```

We need this for Vercel deployment later.

---

## Phase 2: UI Components & Styling (5 minutes)

### Step 2.1: Install shadcn/ui Components

```bash
npx shadcn-ui@latest init
```

When prompted:
- Style: **Default**
- Base color: **Neutral**
- CSS variables: **Yes**

Then install the components we'll need:

```bash
npx shadcn-ui@latest add button card input dropdown-menu
```

If you get React 19 peer dependency errors, let the CLI handle it with `--legacy-peer-deps`.

This gives you beautiful, customizable components pre-built and owned by you (not a black box dependency).

---

## Phase 3: Authentication with Clerk (15 minutes)

### Step 3.1: Create Clerk Account & Project

1. Go to **clerk.com** and sign up
2. Create a new application
3. Choose **Next.js** as your framework
4. Copy your **API Key** and **Publishable Key**

### Step 3.2: Install Clerk & Setup Environment Variables

```bash
npm install @clerk/nextjs
```

Create `.env.local` in your project root:

```env
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_publishable_key_here
CLERK_SECRET_KEY=your_secret_key_here
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/dashboard
NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/dashboard
```

Replace `your_publishable_key_here` and `your_secret_key_here` with values from Clerk dashboard.

### Step 3.3: Add Clerk Middleware

Create `middleware.ts` in your project root:

```typescript
import { clerkMiddleware } from "@clerk/nextjs/server";

export default clerkMiddleware();

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js|png|svg)).*)',
    '/(api|trpc)(.*)',
  ],
};
```

### Step 3.4: Wrap App with ClerkProvider

Update `app/layout.tsx`:

```typescript
import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "My SaaS",
  description: "My awesome SaaS app",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ClerkProvider>
      <html lang="en">
        <body>{children}</body>
      </html>
    </ClerkProvider>
  );
}
```

### Step 3.5: Create Sign-In & Sign-Up Pages

Create `app/sign-in/[[...sign-in]]/page.tsx`:

```typescript
import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50">
      <SignIn />
    </div>
  );
}
```

Create `app/sign-up/[[...sign-up]]/page.tsx`:

```typescript
import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50">
      <SignUp />
    </div>
  );
}
```

### Step 3.6: Test Clerk Locally

```bash
npm run dev
```

Visit `http://localhost:3000/sign-up` and sign up with any email. You should see the sign-up form.

---

## Phase 4: Database Setup with Supabase (12 minutes)

### Step 4.1: Create Supabase Project

1. Go to **supabase.com** and sign up
2. Click **"New Project"**
3. Enter project name: `my-saas`
4. Choose closest region to Budapest (probably EU Central)
5. Generate a strong password and save it
6. Click **"Create new project"** (takes 2-3 minutes)

### Step 4.2: Get Your Supabase Credentials

Once your project is created:
1. Go to **Settings → API**
2. Copy your **Project URL** and **anon public key**
3. Under Clerk integration section, look for **Webhook URL** and **Webhook Secret** (if available)

Add to `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=your_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
```

### Step 4.3: Install Supabase Client

```bash
npm install @supabase/supabase-js
```

Create `lib/supabase.ts`:

```typescript
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
```

### Step 4.4: Create a Users Table in Supabase

1. In Supabase dashboard, go to **SQL Editor**
2. Click **"New query"**
3. Paste this SQL:

```sql
-- Create a function to get Clerk user ID from JWT
create or replace function public.requesting_user_id() returns text as $$
  select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::text;
$$ language sql stable;

-- Create users table
create table public.users (
  id text primary key,
  email text not null,
  name text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Enable Row Level Security
alter table public.users enable row level security;

-- Create policy: users can only see their own data
create policy "Users can view own data"
  on public.users
  for select
  using (id = requesting_user_id());

-- Create policy: users can update their own data
create policy "Users can update own data"
  on public.users
  for update
  using (id = requesting_user_id());
```

4. Click **"Run"**

### Step 4.5: Create a Sync Function (User Profile Creation)

When users sign up with Clerk, we need to sync their data to Supabase. 

Create `app/api/webhooks/clerk/route.ts`:

```typescript
import { Webhook } from "svix";
import { headers } from "next/headers";
import { supabase } from "@/lib/supabase";

export async function POST(req: Request) {
  const payload = await req.json();
  const headersList = await headers();
  const heads = {
    "svix-id": headersList.get("svix-id"),
    "svix-timestamp": headersList.get("svix-timestamp"),
    "svix-signature": headersList.get("svix-signature"),
  };

  const wh = new Webhook(process.env.CLERK_WEBHOOK_SECRET || "");
  let evt = wh.verify(JSON.stringify(payload), heads) as any;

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
```

Add to `.env.local`:

```env
CLERK_WEBHOOK_SECRET=your_webhook_secret_from_clerk_dashboard
```

In Clerk dashboard:
1. Go to **Webhooks** 
2. Create a new endpoint
3. URL: `https://your-domain.com/api/webhooks/clerk` (use Vercel temporary URL when you deploy)
4. Subscribe to: `user.created`
5. Copy the signing secret to your `.env.local`

---

## Phase 5: Create Protected Dashboard (8 minutes)

### Step 5.1: Create Dashboard Layout

Create `app/dashboard/layout.tsx`:

```typescript
import { UserButton } from "@clerk/nextjs";
import Link from "next/link";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col min-h-screen">
      <header className="border-b bg-white">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <Link href="/dashboard" className="text-xl font-bold">
            My SaaS
          </Link>
          <UserButton afterSignOutUrl="/" />
        </div>
      </header>
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-8">
        {children}
      </main>
    </div>
  );
}
```

### Step 5.2: Create Dashboard Hello World Page

Create `app/dashboard/page.tsx`:

```typescript
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";

export default async function DashboardPage() {
  const { userId } = await auth();

  if (!userId) {
    redirect("/sign-in");
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold">Welcome to Your SaaS</h1>
        <p className="text-gray-600 mt-2">You're authenticated and ready to go!</p>
      </div>

      <Card className="p-6">
        <h2 className="text-lg font-semibold mb-4">Getting Started</h2>
        <ul className="space-y-2 text-sm">
          <li>✅ Clerk Authentication: Connected</li>
          <li>✅ Supabase Database: Connected</li>
          <li>✅ Tailwind CSS & shadcn/ui: Installed</li>
          <li>⏳ Next: Implement your business logic</li>
        </ul>
      </Card>
    </div>
  );
}
```

### Step 5.3: Create Public Home Page

Update `app/page.tsx`:

```typescript
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";

export default async function Home() {
  const { userId } = await auth();

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-b from-blue-50 to-white">
      <div className="text-center space-y-6 max-w-2xl px-4">
        <h1 className="text-4xl font-bold">Welcome to My SaaS</h1>
        <p className="text-lg text-gray-600">
          A production-ready SaaS template with authentication, database, and payments.
        </p>

        <div className="flex gap-4 justify-center">
          {userId ? (
            <Link href="/dashboard">
              <Button size="lg">Go to Dashboard</Button>
            </Link>
          ) : (
            <>
              <Link href="/sign-up">
                <Button size="lg">Get Started</Button>
              </Link>
              <Link href="/sign-in">
                <Button size="lg" variant="outline">
                  Sign In
                </Button>
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
```

Test locally:

```bash
npm run dev
```

Visit `http://localhost:3000`. You should see the home page. Sign up, and you should be redirected to the dashboard.

---

## Phase 6: Deploy to Vercel (8 minutes)

### Step 6.1: Push Latest Code to GitHub

```bash
git add .
git commit -m "Add auth, database, and dashboard"
git push origin main
```

### Step 6.2: Create Vercel Project

1. Go to **vercel.com** and sign in with GitHub
2. Click **"Add New..."** → **"Project"**
3. Import your `my-saas` repository
4. Click **"Import"**

### Step 6.3: Add Environment Variables in Vercel

In the Vercel project settings:

1. Go to **Settings → Environment Variables**
2. Add all variables from your `.env.local`:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   - `CLERK_SECRET_KEY`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `CLERK_WEBHOOK_SECRET`

Click **"Save"** and then **"Redeploy"**

### Step 6.4: Update Clerk OAuth Redirect URIs

1. In Clerk dashboard, go to **API Keys → OAuth Endpoints**
2. Add your Vercel URL: `https://your-project.vercel.app`
3. Also add your localhost for development: `http://localhost:3000`

### Step 6.5: Test Deployment

Once deployed, visit your Vercel URL. You should see the home page. Try signing up—it should work end-to-end.

---

## Phase 7: Setup Payments (Lemon Squeezy) (10 minutes)

### Step 7.1: Create Lemon Squeezy Account & Store

1. Go to **lemonsqueezy.com** and sign up
2. Click **"Create store"**
3. Enter store name: `My SaaS`
4. Accept terms

### Step 7.2: Create a Product

1. Go to **Products** → **"Add product"**
2. Name: `Pro Plan`
3. Price: `$9.99` (USD)
4. License terms: `Lifetime`
5. Click **"Create product"**

Copy the **Product ID** (you'll need this later)

### Step 7.3: Get Lemon Squeezy API Credentials

1. Go to **Settings → API**
2. Generate an **API key**
3. Copy it to `.env.local`:

```env
NEXT_PUBLIC_LEMON_SQUEEZY_STORE_ID=your_store_id
LEMONSQUEEZY_API_KEY=your_api_key
LEMONSQUEEZY_WEBHOOK_SECRET=your_webhook_secret_will_be_set_after_webhook_creation
```

### Step 7.4: Create Checkout API Route

Create `app/api/checkout/route.ts`:

```typescript
import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { userId } = await auth();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const response = await fetch(
    `https://api.lemonsqueezy.com/v1/checkouts`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.LEMONSQUEEZY_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        data: {
          type: "checkouts",
          attributes: {
            checkout_data: {
              custom: {
                user_id: userId,
              },
            },
          },
          relationships: {
            store: {
              data: {
                type: "stores",
                id: process.env.NEXT_PUBLIC_LEMON_SQUEEZY_STORE_ID,
              },
            },
            variant: {
              data: {
                type: "variants",
                id: "YOUR_PRODUCT_VARIANT_ID", // Get this from Lemon Squeezy dashboard
              },
            },
          },
        },
      }),
    }
  );

  const data = await response.json();
  return NextResponse.json(data);
}
```

### Step 7.5: Add Checkout Button to Dashboard

Update `app/dashboard/page.tsx`:

```typescript
"use client";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useState } from "react";

export default function DashboardPage() {
  const [loading, setLoading] = useState(false);

  const handleCheckout = async () => {
    setLoading(true);
    const response = await fetch("/api/checkout", {
      method: "POST",
    });
    const data = await response.json();
    if (data.data?.attributes?.url) {
      window.location.href = data.data.attributes.url;
    }
    setLoading(false);
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold">Welcome to Your SaaS</h1>
        <p className="text-gray-600 mt-2">You're authenticated and ready to go!</p>
      </div>

      <Card className="p-6 space-y-4">
        <h2 className="text-lg font-semibold">Upgrade to Pro</h2>
        <p className="text-sm text-gray-600">Get unlimited access for $9.99</p>
        <Button onClick={handleCheckout} disabled={loading}>
          {loading ? "Loading..." : "Upgrade Now"}
        </Button>
      </Card>
    </div>
  );
}
```

### Step 7.6: Create Webhook Handler for Lemon Squeezy

Create `app/api/webhooks/lemon-squeezy/route.ts`:

```typescript
import { NextResponse } from "next/server";
import crypto from "crypto";

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("x-signature");
  const secret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET!;

  // Verify signature
  const hmac = crypto.createHmac("sha256", secret);
  const digest = Buffer.from(
    hmac.update(body).digest("hex"),
    "hex"
  );
  const requestSignature = Buffer.from(signature || "", "hex");

  if (!crypto.timingSafeEqual(digest, requestSignature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const event = JSON.parse(body);

  // Handle order.created event
  if (event.meta.event_name === "order_created") {
    const userId = event.data.attributes.metadata?.user_id;
    // TODO: Update user's subscription status in database
    console.log(`User ${userId} purchased Pro plan`);
  }

  return NextResponse.json({ success: true });
}
```

### Step 7.7: Setup Webhook in Lemon Squeezy

1. In Lemon Squeezy, go to **Settings → Webhooks**
2. Click **"Add webhook"**
3. URL: `https://your-project.vercel.app/api/webhooks/lemon-squeezy`
4. Events: Select `order_created`
5. Click **"Create"**
6. Copy the **Webhook Secret** to your `.env.local` and redeploy to Vercel

---

## Phase 8: Setup Analytics (Plausible) (5 minutes)

### Step 8.1: Create Plausible Account

1. Go to **plausible.io**
2. Sign up (free 30-day trial)
3. Click **"+ New site"**
4. Domain: `your-project.vercel.app`
5. Click **"Create"**

### Step 8.2: Install next-plausible

```bash
npm install next-plausible
```

### Step 8.3: Add Plausible to Layout

Update `app/layout.tsx`:

```typescript
import PlausibleProvider from "next-plausible";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <PlausibleProvider domain="your-project.vercel.app" />
      </head>
      <body>{children}</body>
    </html>
  );
}
```

---

## Phase 9: Final Verification Checklist ✅

- [ ] Home page loads and shows sign-up button
- [ ] Can sign up with email through Clerk
- [ ] Redirected to dashboard after sign-up
- [ ] User data synced to Supabase (check SQL Editor → "users" table)
- [ ] Can click "Upgrade Now" and reach Lemon Squeezy checkout
- [ ] Webhook handler is set up (optional: test with ngrok locally first)
- [ ] Analytics script is loaded (check browser DevTools)
- [ ] Environment variables configured in Vercel

---

## What You Now Have

✅ **Frontend**: Next.js 15 with React 19, TypeScript, Tailwind CSS, shadcn/ui
✅ **Authentication**: Clerk (email, OAuth, MFA ready)
✅ **Database**: Supabase PostgreSQL with Row Level Security
✅ **Payments**: Lemon Squeezy integrated checkout & webhooks
✅ **Analytics**: Plausible (privacy-friendly)
✅ **Deployment**: Vercel with automatic CI/CD from GitHub
✅ **Error Tracking**: Ready for Sentry integration
✅ **Email**: Ready for Resend integration

---

## Next Steps: Implement Business Logic

Now your infrastructure is ready. What to build next:

1. **Create your data models**: Define Supabase tables for your core features
2. **Build API routes**: `/app/api/your-feature/route.ts` for backend logic
3. **Create UI components**: Use shadcn/ui + Tailwind for your features
4. **Add Sentry for errors**: `npm install @sentry/nextjs`
5. **Add Resend for emails**: `npm install resend`
6. **Create subscription gates**: Check user's Lemon Squeezy subscription in API routes before allowing features

---

## Troubleshooting

**Clerk sign-up page is blank?**
- Make sure you've set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` in Vercel environment variables
- Verify OAuth redirect URIs in Clerk dashboard include your Vercel URL

**Supabase webhook not syncing users?**
- Get temporary Vercel preview URL with `vercel dev --public`
- Update Clerk webhook URL to that temporary URL for testing
- Check Vercel Function logs for errors

**Lemon Squeezy checkout not working?**
- Verify `NEXT_PUBLIC_LEMON_SQUEEZY_STORE_ID` is correct
- Check that variant ID matches a real product in your store
- Test with ngrok if you want to test webhooks locally

**Environment variables not loading?**
- Restart your dev server: `npm run dev`
- For Vercel: redeploy after adding env vars (or use `vercel env pull`)

---

**Congratulations!** You now have a production-ready SaaS foundation. Focus on building your unique value proposition—the infrastructure is ready to scale.