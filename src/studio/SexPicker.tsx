import type { UploadSex } from './avatarFiles'

/** Choose who an upload is for (owner request, 29 November 2026); "Según el nombre" keeps the file's name. */
export function SexPicker({ value, onChange }: { value: UploadSex; onChange(sex: UploadSex): void }) {
  const options: { value: UploadSex; label: string }[] = [
    { value: null, label: 'Según el nombre' },
    { value: 'men', label: 'Hombre' },
    { value: 'women', label: 'Mujer' },
  ]
  return (
    <div className="chips" role="radiogroup" aria-label="Para">
      <span className="hint">Para:</span>
      {options.map((o) => (
        <button key={o.label} type="button" role="radio" aria-checked={value === o.value} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
