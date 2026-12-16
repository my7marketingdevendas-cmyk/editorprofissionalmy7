import { describe, expect, it } from "vitest";
import { locationFromTranscript } from "../lib/location";

describe("Localização falada na plaquinha", () => {
  it("preserva cidade e estado sem inventar timestamps em transcrição somente textual", () => {
    expect(locationFromTranscript("Aqui é Fortaleza, Ceará.", [])).toMatchObject({ city: "Fortaleza", state: "CE", start: 0, end: 0 });
  });

  it("não confunde a palavra se com a UF de Sergipe", () => {
    expect(locationFromTranscript("Alô, Londrina, se você quer pneus novos!", [])).toBeNull();
  });

  it("reconhece o estado composto sem confundir Mato Grosso do Sul com Mato Grosso", () => {
    expect(locationFromTranscript("Campo Grande, Mato Grosso do Sul", [])).toMatchObject({ city: "Campo Grande", state: "MS" });
  });
  it("extrai cidade, UF e o trecho com timestamps", () => {
    const result = locationFromTranscript("Aqui é Fortaleza, Ceará.", [
      { start: 2.4, end: 4.1, text: "Aqui é Fortaleza, Ceará." },
    ]);
    expect(result).toMatchObject({ city: "Fortaleza", state: "CE", start: 2.4, end: 4.1 });
  });

  it("não inventa uma localização ausente", () => {
    expect(locationFromTranscript("Pneus novos com oferta.", [
      { start: 0, end: 2, text: "Pneus novos com oferta." },
    ])).toBeNull();
  });

  it("não deduz um estado quando a fala menciona apenas Londrina", () => {
    expect(locationFromTranscript("Alô, Londrina! Vem pra Mega Oferta de pneu novo!", [])).toBeNull();
  });
});
