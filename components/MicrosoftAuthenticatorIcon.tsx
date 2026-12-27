// Official app artwork published by Microsoft Corporation on the App Store:
// https://apps.apple.com/hk/app/microsoft-authenticator/id983156458
// Stored locally so authentication screens never depend on a third-party image request.
export default function MicrosoftAuthenticatorIcon({ className = "size-12" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={"inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-gray-700 " + className}>
      {/* Crop the App Store preview's outer matte in CSS; retain the original logo artwork. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assets/microsoft-authenticator.png" alt="" width={512} height={512} draggable={false} className="size-full scale-[1.46] object-cover" />
    </span>
  );
}
