# Treino do leitor de cartela

Gera `leitor-cartela.bin`, usado por `leitor-cartela.js`. O treino usa só cartelas simuladas.
Requer Python com torch, numpy, pillow e opencv-python-headless, e várias fontes instaladas.

    python3 gen.py 900000 900600 val.npz
    for k in 0 1 2 3; do python3 gen.py $((k*4000)) $((k*4000+4000)) tr$k.npz; done
    python3 train.py det 11   # acha as casas (minutos de treino)
    python3 train.py dig 13   # lê os números
    python3 export.py

Antes de publicar, confira a leitura com fotos reais que não entraram no treino.
