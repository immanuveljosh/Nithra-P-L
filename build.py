import os
base = r"C:\Users\Immanuel\Pictures\Acc"
shell = open(os.path.join(base, "src", "shell.html"), encoding="utf-8").read()
css = open(os.path.join(base, "src", "styles.css"), encoding="utf-8").read()
snap = open(os.path.join(base, "snapshot.json"), encoding="utf-8").read()
parts = []
for name in ["app.js", "app2.js", "app3.js", "app4.js", "app5.js", "app6.js", "app7.js", "app8.js"]:
    parts.append("/* ===== " + name + " ===== */\n" + open(os.path.join(base, "src", name), encoding="utf-8").read())
js = "\n\n".join(parts)
for ph in ["/*__CSS__*/", "/*__SNAPSHOT__*/", "/*__APP_JS__*/"]:
    assert shell.count(ph) == 1, ph
out = shell.replace("/*__CSS__*/", css)
out = out.replace("/*__SNAPSHOT__*/", "window.SNAPSHOT = " + snap + ";")
out = out.replace("/*__APP_JS__*/", js)
p = os.path.join(base, "App-wise-PnL-Dashboard.html")
open(p, "w", encoding="utf-8", newline="\n").write(out)
print("wrote", p, len(out), "bytes")
