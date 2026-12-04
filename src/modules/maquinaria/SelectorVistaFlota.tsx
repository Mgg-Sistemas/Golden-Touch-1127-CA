export type VistaFlotaPrincipal = 'roseton' | 'vitrina' | 'lista';
const VISTAS = [
  { id: 'roseton', icon: '⚙', label: 'Rosetón' },
  { id: 'vitrina', icon: '🎬', label: 'Vitrina' },
  { id: 'lista', icon: '🚜', label: 'Lista' },
] as const;

export function SelectorVistaFlota({ vista, onChange }: { vista: VistaFlotaPrincipal; onChange: (vista: VistaFlotaPrincipal) => void }) {
  return <div className="flo-vistas">
    <span className="flo-vistas-tit">Cómo ver la flota</span>
    <div className="view-toggle" role="tablist" aria-label="Cómo ver la flota">
      {VISTAS.map((v) => <button key={v.id} type="button" role="tab" aria-selected={vista === v.id} className={vista === v.id ? 'active' : ''} onClick={() => onChange(v.id)}><span aria-hidden="true">{v.icon}</span> {v.label}</button>)}
    </div>
  </div>;
}
