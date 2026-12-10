# STUCK

Ferramenta para cruzar a prévia de mercadorias paradas do analista com a exportação SPX e acompanhar um histórico de BRs.

## Como usar

1. Acesse o site publicado ou execute `python3 -m http.server 8000` e abra `http://localhost:8000`.
2. Expanda **Importar e atualizar arquivos** e selecione a prévia do analista (CSV com coluna `TN`). Clique em **Copiar BRs da prévia** para copiar os códigos, um por linha, e colá-los no SPX. Depois selecione a exportação do SPX (CSV com `SLS Tracking Number`). A cópia usa somente a prévia selecionada, não o histórico, e depende da permissão de acesso à área de transferência.
3. Clique em **Cruzar mercadorias**. Depois, substituir qualquer um dos CSVs refaz automaticamente o cruzamento com o outro.
4. No histórico, filtre por operação, cidade, entregador, Status da prévia, Status SPX, avaria, cor, seleção e faixa de dias parados; pesquise por qualquer dado ou ordene por dias, valor, data ou BR. Clique em **Detalhes** para consultar todos os campos importados, incluindo os vazios. A seleção é temporária; as cores ficam salvas. O CSV exportado contém todo o histórico, mesmo com filtros ativos.

Os indicadores no topo são recalculados para o conjunto filtrado: quantidade, valor total da coluna `Valor`, média de dias parados, mercadorias com 7 ou mais dias parados, avarias informadas e BRs encontradas no SPX. A tabela mostra os dados da planilha do analista (operação, cidade, entregador, Status, dias parados, valor e avaria) junto dos campos de acompanhamento do SPX (Status, motivo, estação atual, entrada na estação, esperas, tentativas, Shopee Order SN, datas e metas de SLA, destino da devolução e estação de coleta). **Detalhes** exibe as demais colunas originais.

O histórico mantém os dados da última importação de cada BR, inclusive mercadorias que não aparecem mais na prévia. Cada nova importação substitui os dados daquela BR, sem manter versões anteriores. Se a atualização falhar, a tabela continua mostrando a última versão salva. O horário exibido indica quando os dados daquela BR foram importados; as contagens da última importação são zeradas ao recarregar a página.

O histórico e as cores ficam apenas neste navegador e dispositivo, sem backup automático. O IndexedDB permite armazenar mais dados que o armazenamento anterior, mas continua sujeito ao espaço e às regras do navegador; se faltar espaço, a operação falha e o histórico anterior é preservado. Na primeira abertura, os dados anteriores são copiados para o IndexedDB sem apagar a cópia original. Limpar os dados do navegador ou usar navegação privada pode apagá-los; trocar de navegador ou dispositivo não os transfere. **Limpar arquivos** não apaga o histórico. Arquivos CSV não são guardados nem enviados a um servidor, mas os campos importados são armazenados no navegador; evite compartilhar o dispositivo ou incluir dados sensíveis desnecessários.

A tabela mantém a BR fixa durante a rolagem horizontal e apresenta até 100 mercadorias por página. A caixa no cabeçalho seleciona as mercadorias visíveis naquela página. A busca considera todo o histórico.

Os registros de tratamento da versão anterior permanecem no navegador. Os códigos BR são trazidos para o histórico, mas os dados que não eram armazenados anteriormente só aparecem após nova importação. O aviso na tela permite baixar os registros anteriores em JSON; o tratamento anterior não é exibido ou alterado pela nova interface.

O cruzamento usa o código TN/BR, removendo espaços externos e ignorando diferenças entre maiúsculas e minúsculas. Todos os Status são mantidos. As colunas do SPX recebem o prefixo `SPX:`. Cabeçalhos duplicados, códigos vazios ou repetidos, aspas malformadas e registros com quantidade incorreta de campos são informados como erros.

## Testes

Requer Node.js 18 ou superior. Execute `npm install` e `npm test`.
