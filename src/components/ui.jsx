export function Field({ label, unit, hint, className = "", ...props }) {
  return (
    <label className={`label ${className}`}>
      {label}
      <div className="relative">
        <input className={`input ${unit ? "pr-14" : ""}`} {...props} />
        {unit && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">{unit}</span>}
      </div>
      {hint && <span className="text-xs font-normal text-slate-500">{hint}</span>}
    </label>
  );
}

export function Select({ label, options, className = "", ...props }) {
  return (
    <label className={`label ${className}`}>
      {label}
      <select className="input" {...props}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function Check({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
      <input type="checkbox" className="h-5 w-5 accent-teal-700" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Segmented({ value, onChange, options }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200 p-1">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)}
          className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-bold ${value === o.id ? "bg-white text-slate-900 shadow" : "text-slate-500 hover:text-slate-700"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Notice({ tone = "amber", children }) {
  const tones = {
    amber: "border-amber-300 bg-amber-50 text-amber-900",
    red: "border-red-300 bg-red-50 text-red-900",
    teal: "border-teal-300 bg-teal-50 text-teal-900",
  };
  return <div className={`rounded-xl border px-4 py-3 text-sm font-medium ${tones[tone]}`}>{children}</div>;
}
