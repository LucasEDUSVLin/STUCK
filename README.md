# STUCK

Ferramenta local para cruzar a prévia de mercadorias paradas do analista com a exportação de pedidos do SPX.

## Como usar

1. Inicie um servidor estático na pasta do projeto, por exemplo: `python3 -m http.server 8000`.
2. Abra `http://localhost:8000` no navegador.
3. Selecione a prévia do analista (CSV com a coluna `TN`) e a exportação do SPX (CSV com `SLS Tracking Number`).
4. Clique em **Cruzar mercadorias** para visualizar a tabela e em **Baixar CSV consolidado** para exportar o resultado.

Para atualizar a análise, selecione um novo CSV no campo da prévia ou do SPX. O resultado é recalculado automaticamente usando o outro arquivo já selecionado; o arquivo anterior é substituído, sem guardar histórico. Se houver erro no arquivo novo, o resultado anterior deixa de ser exibido até a correção. Os arquivos selecionados não permanecem após recarregar ou fechar a página.

O cruzamento usa o código TN/BR, removendo espaços externos e ignorando diferenças entre maiúsculas e minúsculas. Todos os Status são mantidos; o aplicativo não filtra mercadorias por Status. As colunas da exportação do SPX recebem o prefixo `SPX:` para diferenciá-las das colunas da prévia.

Os arquivos são processados no navegador e não são enviados a um servidor. Cabeçalhos duplicados, códigos vazios ou repetidos e registros com quantidade incorreta de campos são informados como erros para evitar cruzamentos ambíguos.

## Testes

Requer Node.js 18 ou superior. Execute `npm test`.
