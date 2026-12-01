# Keep warm

Mod (plugin) do Claude Code. Segura o cache de uma conversa grande enquanto você não responde, pra mensagem seguinte não regravar a conversa inteira.

**Feito pra quem usa a assinatura.** Com chave de API, créditos extras ou nuvem de terceiros, leia "Quando não usar" antes.

## Instalar
1. Extraia o zip de modo que a pasta fique em `~/.claude/skills/keep-warm/` (no Windows, `C:\Users\<seu usuário>\.claude\skills\keep-warm\`). Dentro dela devem estar direto `.claude-plugin`, `hooks`, `tests` e este README.
2. Abra uma conversa nova (ou use `/reload-plugins`) e digite `/sleep`: se ele responder, está ligado.

Precisa do Claude Code 2.1.287 ou mais novo (no app desktop, 2.1.286). Foi feito e testado na 2.1.332; nas mais antigas não foi testado.

Instalado assim, vale em **todos os projetos**. Um mod roda com as suas permissões, sem isolamento: se quiser, leia antes o código, que são só `hooks/register.ts` e `hooks/regras.ts`.

## O que faz
A conversa fica num cache por 1 hora desde a última leitura. Passou disso, a mensagem seguinte regrava a conversa inteira, o que numa conversa grande custa muito mais que reler. Este mod manda, aos 55 minutos de pausa, um pedido mínimo (`$.model.fork`, com a resposta "ok"), que relê a conversa do cache e renova a 1 hora. Depois repete a cada 55 minutos.

- **Sozinho:** até 3 horas de pausa (3 pings, que seguram o cache por umas 3h45), só em conversa a partir de 100 mil tokens.
- **A cada ping**, um aviso curto na tela, com a hora.
- **`/sleep 8h`** (ou `2h30`, `90min`, `8`): mantém quente por esse tempo a partir de agora, com no máximo 10 horas desde a última resposta, em conversa de qualquer tamanho.
- **`/sleep off`:** sem pings nesta pausa. Use quando não for voltar à conversa.
- **`/sleep`:** mostra como está e os pings desta pausa e da última que teve algum.

O `/sleep` vale até a próxima mensagem; depois volta o automático.

## Quanto economiza
Ele não diminui a quantidade de tokens: troca gravação cara por leitura barata. Pelo preço de API do Opus 5.5, numa conversa de 255 mil tokens, regravar custa uns US$ 2,06 e um ping uns US$ 0,06. Voltando com o cache ainda quente, depois de mais de 1 hora de pausa, a economia fica em torno de 90% com 1 a 3 pings e de 74% com 8. Quanto isso pesa nos limites da assinatura não é divulgado.

## Quando não usar
- **Chave de API, créditos extras ou nuvem de terceiros:** o cache padrão é de 5 minutos. O primeiro ping chega frio e regrava tudo à toa, uma vez por pausa longa. Desligue o mod. Com chave de API, outra saída é pôr `promptCacheTtl` em `"1h"`.
- **Conversa a que você não volta:** gasta até 3 pings à toa. Use `/sleep off`.

## Recarga do mod e app reaberto
Por conversa, ele guarda a hora da última resposta e da última leitura do cache, o tamanho, o pedido do `/sleep` e os pings da pausa.

- **O mod recarregou** (atualizado, `/reload-plugins`): continua de onde estava, com o pedido. Se o cache esfriou nesse meio-tempo, para.
- **O app reabriu:** não pinga até a próxima resposta, porque o ping repete o último pedido feito desde que o app abriu, e não há nenhum. O `/sleep` diz até que horas o cache fica quente, e o pedido antigo não volta.

Ele separa um caso do outro por uma variável no ambiente do Claude Code (`KEEP_WARM_CONVERSA`), que sobrevive à recarga e some quando o app fecha.

## Quando ele para sozinho
- Chegou no limite de tempo.
- Um ping voltou frio (gravou mais do que leu) ou dois seguidos falharam.
- Passou da hora de pingar (o PC dormiu, o app travou): pingar com o cache frio regravaria a conversa.

## Limites
- Não funciona com o app fechado ou reiniciado, nem com o PC desligado ou dormindo.
- Não funciona em sessão WSL do app nem, instalado na máquina local, em sessão por SSH. Em sessão na nuvem, não conte com ele.
- Não lê arquivo, não grava nada no seu projeto (o guardado fica no armazenamento de plugins do Claude Code, e o de conversa parada há mais de um dia é apagado) e não envia nada além do ping, que vai pro mesmo modelo da conversa e não entra nela.
- O que o `/sleep` responde só aparece na tela; entra na conversa só o nome do comando. Claude Code antigo pode ignorar isso e mandar o texto.
- A 1 hora conta do início do pedido, e o mod conta do fim da resposta: se a última chamada passar de 5 minutos, o ping pode chegar frio. É raro.

## Desligar
Apague a pasta, ou ponha `"enabledPlugins": { "keep-warm@skills-dir": false }` no `~/.claude/settings.json`.

## Testes
`claude plugin test <pasta do mod>` roda os testes de `tests/`, com relógio de mentira.
