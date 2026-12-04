export function AudioAvatar(): React.JSX.Element {
  return (
    <div className="w-9 h-9 shrink-0 rounded-full bg-neutral-900 dark:bg-neutral-100 flex items-center justify-center">
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5 fill-neutral-100 dark:fill-neutral-900"
      >
        <rect x="3" y="9" width="2" height="6" rx="1" />
        <rect x="7" y="6" width="2" height="12" rx="1" />
        <rect x="11" y="3.5" width="2" height="17" rx="1" />
        <rect x="15" y="6" width="2" height="12" rx="1" />
        <rect x="19" y="9" width="2" height="6" rx="1" />
      </svg>
    </div>
  );
}
