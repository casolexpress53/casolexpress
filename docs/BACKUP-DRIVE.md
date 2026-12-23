# Backup diário no Google Drive

## Ligar (uma vez, pelo dono)
1. Ajustes → Dados → **Ligar o backup no Drive** → **Copiar script**.
2. Em script.google.com, com a conta Google **da empresa**: colar, salvar, escolher `instalar` e executar.
3. Autorizar. Em Ajustes, a situação muda para **Em dia**.

Depois disso roda sozinho entre 3h e 4h. Pasta `Casol Express · Backup`, uma subpasta por dia; ficam 30 dias e a primeira cópia de cada mês.
Se passar de 36 horas sem cópia, Ajustes mostra **Atrasado**.

## O que entra
Todas as tabelas do sistema. **Não entram** os arquivos das notas fiscais (só o registro) nem as senhas de acesso.

## Segurança
- O código do script só permite ler. O banco guarda apenas o hash. Suspeita de vazamento: **Gerar novo script** invalida o anterior na hora.
- Os arquivos têm nome e endereço de clientes: não compartilhe a pasta e ligue a verificação em duas etapas na conta.

## Restaurar
1. Baixe a pasta do dia e rode `node scripts/restaurar-backup.mjs <pasta> <saida>` (`--sem-login` para um projeto novo).
2. Rode os `.sql` gerados, em ordem, com `psql` na conexão do banco. Eles só inserem o que falta; `ajustes` volta ao valor da cópia.
