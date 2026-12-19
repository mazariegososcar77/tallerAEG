// Dibuja un PDF pagina por pagina en <canvas>, con pdf.js (el mismo motor que usa
// Chrome/Firefox para su propio visor), en vez de depender de que el navegador sepa
// embeber un PDF en un <iframe>. Android no trae ese soporte -- por eso el visor
// mostraba una tarjeta rota en vez del documento -- y renderizando a canvas se ve
// igual en cualquier navegador, sin ese problema.
//
// pdf.js (con su worker) pesa bastante (~1.2 MB): se importa de forma DINAMICA aqui
// adentro, no arriba del archivo, para que ese peso no entre al paquete principal de
// la app (que cargaria hasta en el login) -- solo se baja la primera vez que alguien
// abre un PDF.
import { useEffect, useRef, useState } from 'react';
import Spinner from './Spinner.jsx';

export default function PdfCanvasViewer({ blob }) {
  const containerRef = useRef(null);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!blob) return undefined;
    let cancelled = false;
    let pdfDoc = null;
    setRendering(true);
    setError(null);

    const render = async () => {
      try {
        const [pdfjsLib, { default: pdfWorkerUrl }] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);
        pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        if (cancelled) return;
        const buffer = await blob.arrayBuffer();
        pdfDoc = await pdfjsLib.getDocument({ data: buffer }).promise;
        const container = containerRef.current;
        if (cancelled || !container) return;
        container.innerHTML = '';
        // Escala al ancho disponible, pero dibuja al doble de resolucion (hasta 2x)
        // para que se vea nitido en pantallas de celular (densidad de pixeles alta).
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);
        const targetWidth = Math.max(container.clientWidth - 16, 280);
        for (let num = 1; num <= pdfDoc.numPages; num++) {
          if (cancelled) return;
          const page = await pdfDoc.getPage(num);
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = targetWidth / baseViewport.width;
          const viewport = page.getViewport({ scale: scale * outputScale });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = targetWidth + 'px';
          canvas.style.height = (viewport.height / outputScale) + 'px';
          canvas.style.display = 'block';
          canvas.style.margin = '0 auto 12px';
          canvas.style.boxShadow = '0 1px 6px rgba(0,0,0,.18)';
          container.appendChild(canvas);
          const ctx = canvas.getContext('2d');
          await page.render({ canvasContext: ctx, viewport }).promise;
          page.cleanup();
        }
        if (!cancelled) setRendering(false);
      } catch (e) {
        if (!cancelled) {
          setError(e.message || 'No se pudo mostrar el PDF');
          setRendering(false);
        }
      }
    };
    render();

    return () => {
      cancelled = true;
      pdfDoc?.destroy?.();
    };
  }, [blob]);

  if (error) {
    return <p className="p-6 text-center text-sm text-red-500">{error}</p>;
  }

  return (
    <div className="relative h-full w-full overflow-auto bg-app">
      {rendering && (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-muted">
          <Spinner size={28} />
          <p className="text-xs">Generando vista previa...</p>
        </div>
      )}
      <div ref={containerRef} className="p-2" style={{ display: rendering ? 'none' : 'block' }} />
    </div>
  );
}
