"""Read-only operations checks. No third-party packages or AI calls."""
import argparse
import concurrent.futures
import datetime
import json
import os
import time
import urllib.request

def probe(name, url, attempts=2):
    if not url.startswith("https://"):
        return {"name":name,"ok":False,"error":"HTTPS required"}
    for attempt in range(1, attempts+1):
        started=time.monotonic()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent":"OperationsController/1.0"}), timeout=10) as response:
                status=response.status
                return {"name":name,"ok":200<=status<300,"status":status,"attempt":attempt,"elapsed_ms":round((time.monotonic()-started)*1000)}
        except Exception as exc:
            error=type(exc).__name__
            if attempt<attempts:
                time.sleep(1)
    return {"name":name,"ok":False,"error":error,"attempt":attempts}

def run(targets):
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        results=list(pool.map(lambda item:probe(*item),targets.items()))
    return {"checked_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"checks":results,"ok":bool(results) and all(r["ok"] for r in results),"scope":"HTTP availability only; business functionality not verified"}

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",default="operations-report.json")
    args=parser.parse_args()
    targets=json.loads(os.environ.get("OPERATIONS_TARGETS","{}"))
    report=run(targets)
    with open(args.output,"w",encoding="utf-8") as f:
        json.dump(report,f,indent=2)
    print(json.dumps(report,indent=2))
    raise SystemExit(0 if report["ok"] else 1)
