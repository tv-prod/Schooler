import { he } from "@/lib/i18n/he";
import { EmailBlocks } from "./blocks";
import { EmailLayout } from "./layout";

/** Simple heading + text + button email (magic link, password reset, alerts). */
export default function ActionEmail(props: { heading: string; body: string; button?: { label: string; url: string }; note?: string }) {
  return (
    <EmailLayout preview={props.heading} footer={he.email.footer}>
      <EmailBlocks
        blocks={[
          { kind: "text", text: props.heading },
          { kind: "text", text: props.body },
          ...(props.button ? [{ kind: "button" as const, url: props.button.url, label: props.button.label }] : []),
          ...(props.note ? [{ kind: "text" as const, text: props.note }] : []),
        ]}
      />
    </EmailLayout>
  );
}
