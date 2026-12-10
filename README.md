# STUCK

Ferramenta para cruzar a prévia de mercadorias paradas do analista com a exportação SPX e acompanhar um histórico de BRs.

## Como usar

1. Acesse o site publicado ou execute `python3 -m http.server 8000` e abra `http://localhost:8000`.
2. Expanda **Importar e atualizar arquivos** e selecione a prévia do analista (CSV com coluna `TN`) e a exportação do SPX (CSV com `SLS Tracking Number`).
3. Clique em **Cruzar mercadorias**. Depois, substituir qualquer um dos CSVs refaz automaticamente o cruzamento com o outro.
4. No histórico, pesquise e selecione mercadorias e escolha uma cor individualmente em cada linha. A seleção é temporária; as cores ficam salvas. O CSV exportado contém todo o histórico, inclusive linhas ocultas pela busca.

O histórico mantém os dados da última importação de cada BR, inclusive mercadorias que não aparecem mais na prévia. Cada nova importação substitui os dados daquela BR, sem manter versões anteriores. Se a atualização falhar, a tabela continua mostrando a última versão salva. O horário exibido indica quando os dados daquela BR foram importados; as contagens da última importação são zeradas ao recarregar a página.

O histórico e as cores ficam apenas neste navegador e dispositivo, sem backup automático. Limpar os dados do navegador ou usar navegação privada pode apagá-los; trocar de navegador ou dispositivo não os transfere. **Limpar arquivos** não apaga o histórico. Arquivos CSV não são guardados nem enviados a um servidor, mas os campos importados são armazenados no navegador; evite compartilhar o dispositivo ou incluir dados sensíveis desnecessários.

Os registros de tratamento da versão anterior permanecem no navegador. Os códigos BR são trazidos para o histórico, mas os dados que não eram armazenados anteriormente só aparecem após nova importação. O aviso na tela permite baixar os registros anteriores em JSON; o tratamento anterior não é exibido ou alterado pela nova interface.

O cruzamento usa o código TN/BR, removendo espaços externos e ignorando diferenças entre maiúsculas e minúsculas. Todos os Status são mantidos. As colunas do SPX recebem o prefixo `SPX:`. Cabeçalhos duplicados, códigos vazios ou repetidos e registros com quantidade incorreta de campos são informados como erros.

## Testes

Requer Node.js 18 ou superior. Execute `npm test`.
