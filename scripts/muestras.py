"""Genera una biblioteca de prueba sintética (fotos, videos, música y archivos dañados).
Uso: python3 scripts/muestras.py <carpeta-destino>"""
import math, random, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

D = Path(sys.argv[1]); random.seed(7)
PALETAS = [((250,170,110),(60,40,90)),((120,190,220),(20,50,90)),((190,220,140),(30,70,60)),((245,205,190),(150,60,80)),((90,110,170),(15,18,40)),((255,225,150),(200,90,50))]

def foto(ruta, ancho, alto, i, fecha=None, giro=None):
    a, b = PALETAS[i % len(PALETAS)]; r = random.Random(i)
    peq = Image.new('RGB', (1, 64)); [peq.putpixel((0, y), tuple(int(a[k]+(b[k]-a[k])*y/63) for k in range(3))) for y in range(64)]
    im = peq.resize((ancho, alto), Image.BICUBIC); d = ImageDraw.Draw(im, 'RGBA'); m = min(ancho, alto)
    cx, cy, s = r.uniform(.2,.8)*ancho, r.uniform(.2,.45)*alto, m*r.uniform(.08,.16)
    d.ellipse((cx-s, cy-s, cx+s, cy+s), fill=(255,245,220,230))
    for c in range(4):
        base = alto*(.55+c*.11); f, g = r.uniform(1.5,4), r.uniform(0,6)
        pts = [(x, base+math.sin(x/ancho*f*math.pi+g)*m*.07) for x in range(0, ancho+1, max(1, ancho//80))]
        d.polygon(pts+[(ancho,alto),(0,alto)], fill=tuple(int(v*(.75-c*.15)) for v in b)+(235,))
    d.text((m*.04, m*.04), f'{ruta.stem}  {ancho}x{alto}', fill='white', font_size=max(14, m//28))
    ex = Image.Exif()
    if fecha: ex[306] = fecha; ex.get_ifd(0x8769)[36867] = fecha
    if giro: ex[274] = giro
    ruta.parent.mkdir(parents=True, exist_ok=True); im.save(ruta, quality=88, exif=ex) if ruta.suffix == '.jpg' else im.save(ruta)

def ff(*a): subprocess.run(['ffmpeg','-v','error','-y',*map(str, a)], check=True)

trabajos = []; n = 0
for carpeta, anio, cuantas in (('Playa 2024',2024,10),('Cumple Emilia',2025,8),('Cuenca',2023,8)):
    for k in range(cuantas):
        w, h = [(2400,1600),(1600,2400),(4000,3000),(3000,4000),(1920,1080)][n % 5]
        trabajos.append((foto, D/'fotos'/carpeta/f'IMG_{anio}{1+n%12:02d}{1+n%27:02d}_{k:03d}.jpg', w, h, n, f'{anio}:{1+n%12:02d}:{1+n%27:02d} 10:{k:02d}:00')); n += 1
trabajos += [(foto, D/'fotos/Raros/pequena.png', 320, 240, 40), (foto, D/'fotos/Raros/panoramica.jpg', 6000, 1200, 41), (foto, D/'fotos/Raros/girada-exif6.jpg', 2400, 1600, 42, '2022:05:06 09:00:00', 6), (foto, D/'fotos/Raros/ñandú & niños’s #1 100% 🎉.jpg', 1600, 1200, 43)]
with ThreadPoolExecutor(6) as ex: list(ex.map(lambda t: t[0](*t[1:]), trabajos))
V = D/'fotos/Videos'; V.mkdir(parents=True, exist_ok=True); M = D/'musica/Suave'; M.mkdir(parents=True, exist_ok=True)
vid = lambda s, t: ['-f','lavfi','-i',f'testsrc2=s={s}:r=30:d={t}','-f','lavfi','-i',f'sine=440:d={t}','-pix_fmt','yuv420p','-shortest']
cmds = [[*vid('1280x720',5),'-c:v','libx264',V/'VID_20240810.mp4'], [*vid('720x1280',4),'-c:v','libx264',V/'vertical.mov'],
        [*vid('960x540',5),'-c:v','libvpx','-deadline','realtime','-b:v','1M','-c:a','libopus',V/'clip.webm'],
        ['-f','lavfi','-i','sine=330:d=20','-b:a','96k',M/'uno.mp3'], ['-f','lavfi','-i','sine=262:d=20','-b:a','96k',M/'dos.mp3']]
with ThreadPoolExecutor(4) as ex: list(ex.map(lambda c: ff(*c), cmds))
shutil.copy(Path(__file__).parent.parent/'test/nucleo/muestra.heic', D/'fotos/Raros/iphone.heic')
# Archivos malos: ninguno debe detener la presentación
X = D/'fotos/Danados'; X.mkdir(parents=True, exist_ok=True)
buena = next((D/'fotos/Cuenca').glob('*.jpg')).read_bytes()
(X/'truncada.jpg').write_bytes(buena[:len(buena)//3]); (X/'vacia.jpg').write_bytes(b''); (X/'texto.jpg').write_text('esto no es una foto')
(X/'solo-cabecera.jpg').write_bytes(buena[:200]); (X/'basura.png').write_bytes(random.randbytes(40000)); (X/'falsa.heic').write_bytes(b'\0\0\0\x18ftypheic'+random.randbytes(9000))
v = (V/'VID_20240810.mp4').read_bytes(); (X/'cortado.mp4').write_bytes(v[:len(v)//2]); (X/'basura.mp4').write_bytes(random.randbytes(80000)); (X/'vacio.mp4').write_bytes(b'')
v = (V/'clip.webm').read_bytes(); (X/'cortado.webm').write_bytes(v[:len(v)//2]); (X/'basura.webm').write_bytes(random.randbytes(80000))
(M/'rota.mp3').write_bytes(random.randbytes(20000))
# Fuera de fotos/: solo los usa la prueba de Windows
E = D/'extremos'; E.mkdir(exist_ok=True); U = D/'unvideo'; U.mkdir(exist_ok=True)
Image.new('RGB', (1, 1), (200, 60, 60)).save(E/'uno.png'); Image.new('CMYK', (800, 600), (0, 128, 255, 0)).save(E/'cmyk.jpg')
Image.new('RGB', (20000, 20000), (60, 120, 60)).save(E/'enorme20k.jpg', quality=70)
cuadros = [Image.new('RGB', (320, 240), (i*40, 80, 120)) for i in range(5)]
cuadros[0].save(E/'anim.gif', save_all=True, append_images=cuadros[1:], duration=200, loop=0)
shutil.copy(V/'VID_20240810.mp4', U)
# Lo que Chromium no abre solo (o solo a veces): para la prueba de Windows. Si el FFmpeg del sistema no trae un códec, se omite.
F = D/'formatos'; S = D/'sinhw'; F.mkdir(exist_ok=True); S.mkdir(exist_ok=True)
viejos = {'xvid.avi': ['-c:v','mpeg4','-vtag','xvid','-c:a','libmp3lame'], 'windows.wmv': ['-c:v','wmv2','-c:a','wmav2'],
          'camara.mpg': ['-c:v','mpeg2video','-c:a','mp2'], 'avchd.mts': ['-c:v','libx264','-c:a','ac3','-f','mpegts'],
          'celular.3gp': ['-s','352x288','-c:v','h263','-c:a','aac'], 'viejo.flv': ['-c:v','flv1','-c:a','libmp3lame','-ar','44100'],
          'pelicula-ac3.mkv': ['-c:v','libx264','-c:a','ac3'], 'iphone-hevc.mov': ['-c:v','libx265','-tag:v','hvc1','-c:a','aac']}
def intentar(c):
    try: ff(*c)
    except subprocess.CalledProcessError: print('se omite', c[-1])
with ThreadPoolExecutor(4) as ex: list(ex.map(lambda x: intentar([*vid('640x480',3), *x[1], F/x[0]]), viejos.items()))
Image.open(next((D/'fotos/Cuenca').glob('*.jpg'))).save(F/'escaner.tif')
if (F/'iphone-hevc.mov').exists(): shutil.copy(F/'iphone-hevc.mov', S)
print(sum(1 for p in D.rglob('*') if p.is_file()), 'archivos en', D)
