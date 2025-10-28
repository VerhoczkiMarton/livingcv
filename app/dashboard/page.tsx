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
        <p className="text-gray-600 mt-2">
          You&apos;re authenticated and ready to go!
        </p>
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
