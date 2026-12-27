import { X } from 'lucide-react';

interface ConfirmActionModalProps {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
}

export function ConfirmActionModal({
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  destructive = false,
}: ConfirmActionModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B1814]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="bg-[#FAF6EF] border border-[#D8CEBB] rounded-xl w-full max-w-md overflow-hidden shadow-2xl">
        <div className="px-6 py-4 bg-[#FAF6EF] border-b border-zinc-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel"
            className="p-1.5 text-zinc-500 hover:text-zinc-900 hover:bg-[#ECE5D8] rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 text-sm text-zinc-600 leading-relaxed">{description}</div>

        <div className="px-6 py-3.5 bg-[#F3EEE4] border-t border-zinc-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="tactile-key px-4 py-2 text-xs font-medium text-zinc-800 rounded-lg cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
              destructive
                ? 'bg-red-700 hover:bg-red-800 text-[#FAF6EF] border border-red-800 shadow-sm'
                : 'tactile-forest'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
