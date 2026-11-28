import {type ReactNode} from 'react';
export default function BrandBanner({label, title, children}: {label: string; title: string; children?: ReactNode}) {
  return <section className="brand-banner">
    <div className="brand-banner-content"><p className="brand-kicker">{label}</p><h2>{title}</h2>{children}</div>
  </section>;
}
