// As Mensagens na cara nova: as Conversas da empresa e os Envios da pessoa, em abas da mesma
// página. Só junta: a lista, a conversa e os envios são os de hoje. Os e-mails do desenho não
// aparecem, porque o app ainda não tem essa tela.
import type { Mensagens } from "@novasce/mensagens";
import type { Conta } from "@novasce/tenancy";
import type { Bancada } from "../bancada/bancada";
import { Abas, Cabeca } from "../cara/Pagina";
import { ListaDosEnvios, useEnvios } from "../pastas/Envios";
import { Conversas, useConversas } from "./pagina";
import { useSoALista } from "./usar";

/** Cada aba é uma página do app: o menu, o caminho de volta e o resto da janela seguem os mesmos. */
export type AbaDasMensagens = "mensagens" | "envios";
const FRASE: Record<AbaDasMensagens, string> = { mensagens: "Quem falou com você", envios: "O que você tem para mandar" };

export function MensagensNova(p: {
  aba: AbaDasMensagens;
  ir: (aba: AbaDasMensagens) => void;
  /** Os Envios só existem com o modo avançado, como hoje. */
  comEnvios: boolean;
  conta: Conta;
  mensagens: Mensagens;
  bancada: Bancada;
  prazo: number;
  mudarPrazo: (dias: number) => void;
  entrar: () => void;
  semRelogio?: boolean;
}) {
  const { aba } = p;
  const nosEnvios = aba === "envios";
  const { eu, fora, area, lendo, esperam } = useConversas(p);
  const envios = useEnvios({ ...p, ligada: p.comEnvios });
  useSoALista(p.mensagens, nosEnvios ? (eu?.id ?? null) : null, p.semRelogio);
  return (
    <div className={nosEnvios ? "pagina da-fila envios cara cn-pagina" : "pagina mensagens cara cn-pagina"} data-pagina={aba} data-estado={nosEnvios ? undefined : fora ? "fora" : area}>
      <Cabeca titulo={FRASE[aba]} lendo={nosEnvios ? envios.leitura.fase === "carregando" : lendo}>
        {p.comEnvios ? (
          <Abas
            rotulo="Mensagens"
            aberta={aba}
            ir={p.ir}
            abas={[
              { id: "mensagens", rotulo: "Conversas", numero: esperam, conta: "Mensagens que esperam você" },
              { id: "envios", rotulo: "Envios", numero: envios.quantos("a-enviar") + envios.paraCobrar, conta: "Para enviar e para cobrar" },
            ]}
          />
        ) : null}
      </Cabeca>
      {nosEnvios ? <ListaDosEnvios {...p} envios={envios} nova /> : <Conversas {...p} nova />}
    </div>
  );
}
