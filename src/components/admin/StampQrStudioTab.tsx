<div
  className="qr-flip-scene w-full max-w-[290px] cursor-pointer"
  onClick={() => setVariant((v) => (v === 'template' ? 'plain' : 'template'))}
>
  <div
    className="qr-flip-card"
    data-flipped={variant === 'plain' ? 'true' : 'false'}
  >
    <div className="qr-flip-face bg-white border border-zinc-200 rounded-md p-2 flex items-center justify-center">
      {previewUrl ? (
        <img
          src={previewUrl}
          alt={`QR pass preview for ${activeReg.name}`}
          referrerPolicy="no-referrer"
          className="w-full h-auto rounded"
        />
      ) : null}
    </div>
    <div className="qr-flip-face qr-flip-face-back bg-white border border-zinc-200 rounded-md p-2 flex items-center justify-center">
      {previewUrl ? (
        <img
          src={previewUrl}
          alt={`Plain QR preview for ${activeReg.name}`}
          referrerPolicy="no-referrer"
          className="w-full h-auto rounded"
        />
      ) : null}
    </div>
  </div>
</div>
