import { Icon, type IconName } from "@/components/ui/icon";

/** Centered empty / error state (TV OS surface tokens). */
export function StateBox({ icon, title, text, children }: { icon: IconName; title?: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="state">
      <div className="state-ic"><Icon name={icon} size={24} /></div>
      {title ? <h1 className="h1" style={{ fontSize: 22 }}>{title}</h1> : null}
      {text ? <p className="mut" style={{ margin: 0 }}>{text}</p> : null}
      {children}
    </div>
  );
}
