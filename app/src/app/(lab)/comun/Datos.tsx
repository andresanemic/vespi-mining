// Datos como rótulo pequeño sobre su cifra, en grilla y sin divisores.
// Cifras en IBM Plex con números tabulares.
export default function Datos({ items, etiqueta }: { items: { rotulo: string; cifra: string | number; nota?: string }[]; etiqueta: string }) {
  return <dl className="m2-datos-grilla" aria-label={etiqueta}>
    {items.map(item => <div key={item.rotulo}>
      <dt>{item.rotulo}</dt>
      <dd><strong>{item.cifra}</strong>{item.nota && <span> {item.nota}</span>}</dd>
    </div>)}
  </dl>;
}
