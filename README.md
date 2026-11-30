# keep-warm

Mod do Claude Code que segura o cache de conversas grandes enquanto você não responde, pra mensagem seguinte não regravar a conversa inteira. O que ele faz, quanto economiza e quando **não** usar: [plugins/keep-warm/README.md](plugins/keep-warm/README.md).

## Instalar

```
claude plugin marketplace add Beawnk/keep-warm
claude plugin install keep-warm@mods-da-bea
```

Abra uma conversa nova (ou use `/reload-plugins`) e digite `/sleep`.

## Atualizar, desligar, remover

```
claude plugin marketplace update mods-da-bea
claude plugin update keep-warm@mods-da-bea
claude plugin disable keep-warm@mods-da-bea
claude plugin uninstall keep-warm@mods-da-bea
```

Quem instalou pelo zip, em `~/.claude/skills/`, deve apagar aquela pasta antes de instalar por aqui.
