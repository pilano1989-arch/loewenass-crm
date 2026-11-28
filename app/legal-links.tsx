const legalLinks = [
  { label: "Impressum", href: "https://loewenass.de/impressum/" },
  { label: "Datenschutz", href: "https://loewenass.de/datenschutz/" },
];

export default function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav aria-label="Rechtliche Hinweise" className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${className}`}>
      {legalLinks.map((link) => (
        <a
          key={link.href}
          href={link.href}
          target="_blank"
          rel="noreferrer"
          className="underline-offset-4 transition hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {link.label}
        </a>
      ))}
    </nav>
  );
}
