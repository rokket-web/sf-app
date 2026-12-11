// Shown before any assessment / results / comparison: the viewer must pick Work or Personal.
// Work shows the Oxygen Profile - Standard Version, Personal shows the Oxygen Profile (see pickVariant).
// A plain GET form, so choosing reloads the same page with ?context=work|personal.
export function ChooseContext({
  title,
  hidden = {},
  back,
}: {
  title: string;
  hidden?: Record<string, string | undefined>;
  back?: React.ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 space-y-4 p-6">
      {back}
      <h1 className="text-2xl font-semibold">{title}</h1>
      <form method="get" className="space-y-3">
        {Object.entries(hidden).map(([k, v]) =>
          v ? <input key={k} type="hidden" name={k} value={v} /> : null,
        )}
        <label className="block">
          <span className="text-sm">Which assessment do you want to view?</span>
          <select
            name="context"
            required
            defaultValue=""
            className="mt-1 w-full rounded border border-black/20 px-3 py-2 dark:border-white/30 dark:bg-transparent"
          >
            <option value="" disabled>
              Select…
            </option>
            <option value="work">Work</option>
            <option value="personal">Personal</option>
          </select>
        </label>
        <button className="rounded bg-primary px-4 py-2 text-white hover:brightness-110">View</button>
      </form>
    </main>
  );
}
