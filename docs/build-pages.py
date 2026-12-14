"""Turns PRIVACY.md and SUPPORT.md into web pages in docs/. Run from the project folder: python3 docs/build-pages.py"""
import html, re

def inline(s):
    s = html.escape(s, quote=False)
    s = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'<a href="\2">\1</a>', s)
    return re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', s)

def render(md):
    out = []
    for block in re.split(r'\n\s*\n', md.strip()):
        lines = block.split('\n')
        if block.startswith('## '):
            title = block[3:]
            out.append(f'<h2 id="{re.sub(r"[^a-z]+", "-", title.lower()).strip("-")}">{inline(title)}</h2>')
        elif block.startswith('- '):
            out.append('<ul>' + ''.join(f'<li>{inline(l[2:])}</li>' for l in lines) + '</ul>')
        elif block.startswith('|'):
            rows = [[inline(c.strip()) for c in l.strip('|').split('|')] for l in lines]
            head, body = rows[0], rows[2:]
            out.append('<table><thead><tr>' + ''.join(f'<th>{c}</th>' for c in head) + '</tr></thead><tbody>'
                       + ''.join('<tr>' + ''.join(f'<td data-l="{h}">{c}</td>' for h, c in zip(head, r)) + '</tr>' for r in body)
                       + '</tbody></table>')
        else:
            out.append(f'<p>{inline(block)}</p>')
    return '\n'.join(out)

def build(source, output, description):
    md = open(source, encoding='utf-8').read()
    title, rest = md.split('\n', 1)
    intro, body = rest.split('\n## ', 1)
    page = open('docs/page-template.html', encoding='utf-8').read()
    for key, value in {'title': inline(title[2:]), 'description': html.escape(description), 'intro': render(intro), 'body': render('## ' + body)}.items():
        page = page.replace('{{' + key + '}}', value)
    open(output, 'w', encoding='utf-8').write(page)

build('PRIVACY.md', 'docs/privacy.html', 'The privacy policy for Housemates, an app for sharing chores and splitting costs. It explains what the app stores, who can see it, how long it is kept and how to delete it. A plain reading page with a yellow header and a drawing of a house.')
build('SUPPORT.md', 'docs/support.html', 'Help for Housemates, an app for sharing chores and splitting costs: how to get in touch, delete your account, join a house, and fix common problems.')
