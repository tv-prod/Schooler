import type { EmailBlock } from "@/lib/email/merge";
import { he } from "@/lib/i18n/he";
import { EmailBlocks } from "./blocks";
import { EmailLayout } from "./layout";

export default function AccessEmail({ preview, blocks }: { preview: string; blocks: EmailBlock[] }) {
  return (
    <EmailLayout preview={preview} footer={he.email.footer}>
      <EmailBlocks blocks={blocks} />
    </EmailLayout>
  );
}
