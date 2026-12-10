-- v1573 — todas as NFs de saída (livsaida) de um cliente, em qualquer ano. SÓ LEITURA.
-- Parâmetro :abertos = "CNPJ|NOME" (o agente recebe do sistema em /api/km/consulta?pendente=1)
SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY;
WITH p AS (SELECT regexp_replace(split_part(:'abertos', '|', 1), '\D', '', 'g') AS doc, upper(trim(split_part(:'abertos', '|', 2))) AS nome)
SELECT json_build_object('geradoEm', now(), 'consulta', :'abertos', 'nfs', coalesce(json_agg(x ORDER BY x.emissao), '[]'::json))
FROM (
  SELECT ls.nnumeronfsai::text AS numero, ls.demissenfsai AS emissao, ls.nnvalornfsai AS valor,
         coalesce(ls.cnfcancnfsai, 'N') = 'S' AS cancelada,
         pn.ncodigopedid::text AS pedido,
         coalesce(cn.cnomeclien, sn.cnomecliente, pn.cliente) AS cliente,
         coalesce(nullif(trim(cn.ccnpjclien),''), nullif(trim(cn.ccpfclien),'')) AS cnpj,
         row_to_json(ls) AS livsaida
    FROM livsaida ls
    LEFT JOIN pedidos pn ON pn.nnumeropedid = ls.nnumeropedid
    LEFT JOIN solpedid sn ON sn.nnumeropedid = ls.nnumeropedid
    LEFT JOIN solclien cn ON cn.nnumeroclien = coalesce(sn.nnumeroclien, pn.nnumeroclien), p
   WHERE (length(p.doc) >= 8 AND regexp_replace(coalesce(cn.ccnpjclien, cn.ccpfclien, ''), '\D', '', 'g') LIKE p.doc || '%')
      OR (p.nome <> '' AND (upper(coalesce(cn.cnomeclien, sn.cnomecliente, pn.cliente, '')) LIKE '%' || p.nome || '%' OR upper(coalesce(cn.cnfantaclien, '')) LIKE '%' || p.nome || '%'))
) x;
