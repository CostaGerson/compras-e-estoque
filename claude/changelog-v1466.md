# v1466 — Conector do Claude (MCP) para tarefas e caixa de entrada

- **Meu perfil › Conector do Claude:** gera um link secreto (`/api/mcp/<token>`), que pode ser desativado ou trocado. O banco guarda só o hash.
- No claude.ai: Configurações › Conectores › Adicionar conector personalizado › colar o link. Depois funciona no app do celular, inclusive por voz.
- O Claude age como o usuário dono do link, com as mesmas permissões do ERP:
  - Tarefas: `listar_tarefas` (atrasadas, pendentes ou todas, com período e escopo), `ver_tarefa`, `criar_tarefa`, `alterar_tarefa` (reagendar, hora, título, responsável), `concluir_tarefa`
  - Caixa de entrada: `caixa_de_entrada`, `enviar_mensagem` (por id ou nome, com push), `marcar_mensagem_lida`
  - `listar_pessoas`
- Arquivos: `lib/mcpClaude.js`, `api/mcp/[token]`, `api/mcp/link`, campos `Usuario.mcpTokenHash` e `mcpCriadoEm` (aplicados pelo `prisma db push` na subida).
