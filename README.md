<p align="center">
  <img src="assets/banner.svg" alt="keep-warm: com ele, três pings mantêm o cache aquecido por até 3h45; sem ele, o cache esfria depois de 1 hora" width="100%">
</p>

<p align="center">
  <a href="#-instalar">Instalar</a> ·
  <a href="#-como-funciona">Como funciona</a> ·
  <a href="#-comandos">Comandos</a> ·
  <a href="#-quanto-economiza">Quanto economiza</a> ·
  <a href="#-limites">Limites</a>
</p>

**keep-warm** é um mod (plugin) do [Claude Code](https://claude.com/claude-code). Ele segura o cache de uma conversa grande enquanto você não responde, pra mensagem seguinte não regravar tudo.

> [!WARNING]
> **Feito pra quem usa a assinatura.** Com chave de API, créditos extras ou nuvem de terceiros, o cache padrão dura 5 minutos: o ping chega frio e regrava a conversa à toa. Nesse caso não use. Com chave de API, outra saída é pôr `promptCacheTtl` em `"1h"`.

## 📦 Instalar

Um comando de cada vez:

```
claude plugin marketplace add Beawnk/keep-warm
```

```
claude plugin install keep-warm@mods-da-bea
```

Abra uma conversa nova (ou use `/reload-plugins`) e digite `/sleep`. Se ele responder, está ligado em todos os seus projetos.

Precisa do Claude Code 2.1.287 ou mais novo (no app desktop, 2.1.286). Foi testado na 2.1.332.

<details>
<summary><b>Atualizar, desligar ou remover</b></summary>

| Pra | Comando |
|---|---|
| Buscar a versão nova | `claude plugin marketplace update mods-da-bea` |
| Atualizar | `claude plugin update keep-warm@mods-da-bea` |
| Desligar | `claude plugin disable keep-warm@mods-da-bea` |
| Ligar de novo | `claude plugin enable keep-warm@mods-da-bea` |
| Remover | `claude plugin uninstall keep-warm@mods-da-bea` |

Quem instalou pelo zip, em `~/.claude/skills/`, deve apagar aquela pasta antes de instalar por aqui.

</details>

## ☕ Como funciona

A cada mensagem, o Claude recebe a conversa inteira de novo. Ela fica num cache por **1 hora desde a última leitura**. Passou disso, a próxima mensagem **regrava tudo**, o que no Opus 5.5 custa 40 vezes mais que reler.

```mermaid
flowchart LR
    A["Você para de responder"] --> B["55 min de pausa"]
    B --> C["Ping: relê a conversa do cache"]
    C --> D["A 1 hora recomeça"]
    D --> B
    D -. "chegou no limite" .-> E["Para sozinho"]
```

- **Automático:** em conversa a partir de 100 mil tokens, por até 3 horas (3 pings, que seguram o cache por umas 3h45).
- **Discreto:** o ping não entra na conversa e não mexe em arquivos. Só aparece um aviso curto na tela.
- **Sobrevive à recarga do mod:** continua de onde estava, com o pedido do `/sleep`.
- **Para sozinho** no limite de tempo, se um ping voltar frio, se dois seguidos falharem ou se passar da hora (PC dormindo, app travado).

## 💬 Comandos

| Comando | O que faz |
|---|---|
| `/sleep` | Mostra como está e os pings já feitos |
| `/sleep 8h` | Mantém quente por esse tempo, em conversa de qualquer tamanho (máximo: 10h desde a última resposta) |
| `/sleep 2h30` ou `/sleep 90min` | O mesmo, em outros formatos |
| `/sleep off` | Sem pings nesta pausa: use quando não for voltar |

O `/sleep` vale até a sua próxima mensagem. Depois volta o automático.

## 💰 Quanto economiza

Ele não diminui a quantidade de tokens: troca gravação cara por leitura barata. Uma conversa de 255 mil tokens no Opus 5.5, pelo preço de API:

| Situação | Pings | Sem | Com | Resultado |
|---|:-:|--:|--:|---|
| Volta antes de 55 min | 0 | US$ 0,07 | US$ 0,07 | ⚪ nada muda |
| Volta entre 55 min e 1h | 1 | US$ 0,07 | US$ 0,12 | 🔴 perde US$ 0,06 |
| Volta entre 1h e 1h50 | 1 | US$ 2,06 | US$ 0,12 | 🟢 **economiza 94%** |
| Volta entre 1h50 e 2h45 | 2 | US$ 2,06 | US$ 0,18 | 🟢 **economiza 91%** |
| Volta entre 2h45 e 3h45 | 3 | US$ 2,06 | US$ 0,24 | 🟢 **economiza 88%** |
| Volta depois de 3h45, sem `/sleep` | 3 | US$ 2,06 | US$ 2,24 | 🔴 perde US$ 0,18 |
| Dorme com `/sleep 8h`, volta em até 8h20 | 8 | US$ 2,06 | US$ 0,54 | 🟢 **economiza 74%** |
| Não volta mais | 3 | 0 | US$ 0,18 | 🔴 perde US$ 0,18 |
| Não volta, com `/sleep off` | 0 | 0 | 0 | ⚪ nada muda |

> [!NOTE]
> Valores calculados com os preços de novembro de 2026 e as medidas de uma pausa real de 7h46 com 8 pings. Quanto isso pesa nos limites da assinatura não é divulgado, então a economia lá pode ser outra.

<details>
<summary><b>Outros modelos</b></summary>

A mesma conversa de 255 mil tokens:

| Modelo | Regravar | Um ping | Economia com 3 pings | Com 8 |
|---|--:|--:|:-:|:-:|
| Fable 5.2 | US$ 4,11 | US$ 0,07 | 93% | 85% |
| Opus 5.5 | US$ 2,06 | US$ 0,06 | 88% | 74% |
| Sonnet 5.5 | US$ 1,03 | US$ 0,03 | 88% | 74% |
| Haiku 5.5 | US$ 0,26 | US$ 0,01 | 78% | 52% |

</details>

## 🧊 Limites

- O app e o PC precisam ficar ligados. Reaberto o app, ele só volta a pingar depois da próxima resposta; até lá, o `/sleep` diz até que horas o cache fica quente.
- Não funciona em sessão WSL do app nem, instalado na máquina local, em sessão por SSH. Na nuvem, não conte com ele.
- A 1 hora conta do início do pedido, e o mod conta do fim da resposta. Se a última chamada passar de 5 minutos, o ping pode chegar frio. É raro.
- O que o `/sleep` responde só aparece na tela; entra na conversa só o nome do comando (Claude Code antigo pode mandar o texto).
- Ele guarda a conta de cada conversa no armazenamento de plugins do Claude Code, nunca no seu projeto, e apaga a de conversa parada há mais de um dia.

## 🔍 O código

Um mod roda com as suas permissões, sem isolamento, então vale ler antes. São dois arquivos:

- [`regras.ts`](plugins/keep-warm/hooks/regras.ts): quando pingar e quando parar.
- [`register.ts`](plugins/keep-warm/hooks/register.ts): a ligação com o Claude Code e o comando `/sleep`.

Pra rodar os testes, com relógio de mentira, depois de clonar o repositório:

```
claude plugin test plugins/keep-warm
```
