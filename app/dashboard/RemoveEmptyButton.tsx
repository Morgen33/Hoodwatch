"use client";

export function RemoveEmptyButton({ count, action }: { count: number; action: (fd: FormData) => void | Promise<void> }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Permanently delete ${count} empty Space${count === 1 ? "" : "s"}?\n\nOnly Spaces with no reactions and no listener data are removed. Spaces with any reactions or listener counts are never touched. This can't be undone.`)) e.preventDefault();
      }}
    >
      <button className="btn">Remove empty Spaces ({count})</button>
    </form>
  );
}
