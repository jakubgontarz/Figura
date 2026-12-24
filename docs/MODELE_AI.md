# Modele dla „Zaznaczenia AI”

Narzędzie działa w pełni lokalnie. **Modeli nie ma w instalatorze ani w repozytorium** – wskazujesz je sam.

## Gdzie położyć model
Ustawienia → *Zaznaczenie AI* → folder modeli (domyślnie `%APPDATA%\pl.figura.app\models`; przycisk *Otwórz* pokazuje go w Eksploratorze). Każdy model ma własny podfolder:

```
models\
  sam2-tiny\
    model.json
    encoder.with_runtime_opt.ort
    decoder.onnx
```

Gotowe przykłady `model.json`: `docs/przyklady/sam2-tiny/`, `docs/przyklady/mobilesam/`. Pliki mniejsze niż 64 KB są odrzucane (to zwykle wskaźnik Git LFS, a nie model).

## Skąd wziąć SAM 2 Tiny
* Hugging Face: `SharpAI/sam2-hiera-tiny-onnx` (licencja Apache-2.0) – pliki `encoder` i `decoder` pobierz `encoder.with_runtime_opt.ort` (wersja dla przeglądarki/WebGPU, 128 MB; zwykły `encoder.onnx` nie wczytuje się w onnxruntime-web) oraz `decoder.onnx`.
* Ustawienia → *Zaznaczenie AI* → *Pobierz model* robi to samo po jawnym potwierdzeniu (adres bazowy można zmienić; to jedyne połączenie sieciowe tej funkcji).
* Alternatywa: MobileSAM (Apache-2.0), eksport ONNX z osobnym koderem i dekoderem.
* Uwaga: EdgeSAM ma inną licencję – sprawdź ją przed użyciem.

## Weryfikacja
Ustawienia → *Zaznaczenie AI* → przycisk **Test modelu**: pokazuje środowisko (WebGPU, wątki), rzeczywiste nazwy tensorów enkodera i dekodera oraz próbną segmentację. Jeśli nazwy różnią się od domyślnych, wpisz właściwe w `model.json` (sekcja `tensors`). Program niczego nie zgaduje.

## Szybkość i rozmiar
* Wersje `.ort` lub kwantyzowane int8 są mniejsze/szybsze; w `model.json` wskaż je w `encoder.file`/`decoder.file`. Plików modeli nie konwertujemy w programie.
* Skrypt pomocniczy `tools/prepare_sam2.py` (**nieprzetestowany**) pokazuje, jak zrobić kwantyzację int8 przez onnxruntime.
* Wykonawca: najpierw WebGPU, potem WASM (bez wątków, jeśli strona nie jest `crossOriginIsolated`).

## Licencje
onnxruntime-web – MIT; SAM 2 i MobileSAM – Apache-2.0.
