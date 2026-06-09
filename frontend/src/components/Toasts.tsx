import { useToastStore } from "../store/toastStore";

const kindCls: Record<string, string> = {
  info: "bg-slate-800 border-slate-600",
  success: "bg-green-600/90 border-green-400",
  error: "bg-red-600/90 border-red-400",
};

export function Toasts() {
  const { toasts, dismiss } = useToastStore();
  return (
    <div className="fixed bottom-4 right-4 z-[100] space-y-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          onClick={() => dismiss(t.id)}
          className={`cursor-pointer rounded-lg border px-4 py-2.5 text-sm text-white shadow-lg max-w-sm ${kindCls[t.kind]}`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
