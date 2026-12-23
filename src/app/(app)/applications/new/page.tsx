import { ApplicationForm } from "@/components/application-form";
import { todayInSeoul } from "@/lib/dates";
import { DEMO_MAX_IMAGE_BYTES } from "@/lib/demo-seed";
import { MAX_IMAGE_BYTES } from "@/lib/image-input";
import { requireLogin } from "@/lib/session";
import { createApplication } from "../actions";

export default async function NewApplicationPage() {
  const { isDemo } = await requireLogin();
  const today = todayInSeoul();

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">새 지원 등록</h1>
      <ApplicationForm
        action={createApplication}
        initial={{ status: "applied", appliedAt: today }}
        today={today}
        withStatus
        captureMaxBytes={isDemo ? DEMO_MAX_IMAGE_BYTES : MAX_IMAGE_BYTES}
        submitLabel="등록"
        cancelHref="/"
      />
    </section>
  );
}
