# Compuzone fixtures

Saved on 2026-12-16 from the public listing fragment used by Compuzone's own
`product_list.js`:

```
https://www.compuzone.co.kr/product/product_list.php
  ?actype=getList&BigDivNo=4&MediumDivNo=1016&DivNo=0&PageCount=20
  &StartNum=0&PageNum=1&ScrollPage=1&PreOrder=recommand&lvm=L
  &ps_po=P&ProductType=list&PageType=ProductList
```

The server sends EUC-KR (`text/html; charset=euc-kr`). The files here were
decoded from EUC-KR and re-saved as UTF-8 HTML fragments so the tests are
portable; `PageFetcher` performs the same decode from the response charset in
production.

| File | Category | Live total |
| --- | --- | --- |
| `gpu_page_1.html` | 그래픽카드 (MediumDivNo=1016) | 653 |
| `cpu_page_1.html` | CPU (MediumDivNo=1012) | 387 |
| `memory_page_1.html` | 메모리 > PC용 (MediumDivNo=1014, DivNo=2036) | 153 |

Each page contains 20 cards. `*_expected.json` lists the displayed
`(ProductNo, price text, name)` triples exactly as saved. `robots.txt` is the
live file (`User-agent: *` / `Allow:/`). No test opens a socket.
