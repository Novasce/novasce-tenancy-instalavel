// Os ícones do menu, de traço fino, desenhados aqui: 18 px numa grade de 24.
const TRACOS = {
  mais: "M12 5v14M5 12h14",
  agora: "M12 3l9 9-9 9-9-9z",
  quadro: "M4 4h16v16H4zM10 4v16M15 4v16",
  notas: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  mensagens: "M4 5h16v11h-9l-4 4v-4H4zM8 9h8M8 12h5",
  agentes: "M5 9h14v10H5zM12 9V5M9 14h.01M15 14h.01M2 13v3M22 13v3",
  sessoes: "M3 5h18v14H3zM7 10l3 2.5L7 15M13 15h4",
  continuar: "M7 5l11 7-11 7z",
  envios: "M4 12L20 4l-5 16-3.5-6.5zM11.5 13.5L20 4",
  fora: "M7 4v16M7 14c0-4 10-2 10-7M17 4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3",
  relatorio: "M5 20V11M12 20V4M19 20v-6",
  ajustes: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4M9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  feitos: "M4 12a8 8 0 1 0 3-6.2M4 4v4.5h4.5M12 8v4.5l3 2",
  rotinas: "M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3M18 3v4h-4M6 21v-4h4",
  cerebros: "M12 5a3 3 0 0 0-5.5 1.5A3.2 3.2 0 0 0 5 12a3.2 3.2 0 0 0 2 5.5A2.8 2.8 0 0 0 12 18zM12 5a3 3 0 0 1 5.5 1.5A3.2 3.2 0 0 1 19 12a3.2 3.2 0 0 1-2 5.5A2.8 2.8 0 0 1 12 18zM12 10H9M12 14h3",
  ajuda: "M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17.5h.01",
} as const;
export type NomeDoIcone = keyof typeof TRACOS;

export function Icone({ nome }: { nome: NomeDoIcone }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRACOS[nome]} />
    </svg>
  );
}
