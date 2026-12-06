import sys, pathlib
d = pathlib.Path(sys.argv[0]).parent
for src in sys.argv[1:]:
    p = d / src
    t = p.read_text()
    t = t.replace('<link rel="stylesheet" href="shell.css">', '<style>\n' + (d/'shell.css').read_text() + '</style>')
    t = t.replace('<script src="engine.js"></script>', '<script>\n' + (d/'engine.js').read_text() + '</script>')
    (d / src.replace('.src.html', '.html')).write_text(t)
    print('built', src)
