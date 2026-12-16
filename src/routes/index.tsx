import { createFileRoute } from "@tanstack/react-router";
import { My7Editor } from "../components/my7-editor";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MY7 Editor — Edição automática de comerciais" },
      { name: "description", content: "Importe vídeos brutos, revise os cortes e exporte comerciais editados no padrão My7 Assessoria." },
      { property: "og:title", content: "MY7 Editor — Edição automática de comerciais" },
      { property: "og:description", content: "Cortes por atividade vocal, elementos originais, revisão e exportação em lote." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: My7Editor,
});
