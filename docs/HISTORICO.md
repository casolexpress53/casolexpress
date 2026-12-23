# Histórico arquivado

**Nada é apagado nem movido do banco.** "Arquivado" quer dizer só que o app não carrega aquele período ao abrir.

- **Quando:** a quinzena terminou antes dos últimos 3 meses inteiros **e** está toda paga, em todas as parceiras (sem acerto aberto, complemento a pagar, motorista sem valor ou entrega sem motorista). A primeira quinzena com pendência segura as seguintes. Quem marca é o sistema, quando o dono abre.
- **O que sempre carrega:** romaneios, acertos, caixa, motoristas e os pacotes ainda pendentes de entrega, de qualquer data.
- **Para ver:** escolher o período antigo em qualquer tela. A tela fica coberta até chegar tudo, para ninguém ver número pela metade.
- **Importação:** confere também com o que está arquivado, para um pacote antigo não entrar duas vezes.
- **Mudou algo antigo** (ex.: entrega atrasada): o período volta sozinho para a tela.
- **Situação e pendências:** Ajustes → Dados → Histórico. Código: `src/arquivo.js`, `src/sync.js`; banco: `supabase/arquivo.sql`.
- O backup do Drive copia **tudo**, inclusive o arquivado.
