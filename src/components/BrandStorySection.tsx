import React, { useState } from 'react';
import { ArrowRight, Check, Instagram, MessageCircle } from 'lucide-react';
import type { CommunityPhoto } from '../types';
import { apiRequest } from '../lib/api';
import { useStoreTexts } from '../lib/storeTexts';

interface BrandStorySectionProps {
  community: CommunityPhoto[];
  onOpenCustomizer: () => void;
}

export const BrandStorySection: React.FC<BrandStorySectionProps> = ({
  community,
  onOpenCustomizer,
}) => {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const { tx, tAttr } = useStoreTexts();

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/newsletter', {
        method: 'POST',
        body: JSON.stringify({ email, name, source: 'historia_newsletter' }),
      });
      setFeedback({ ok: true, text: res.message });
      setEmail('');
      setName('');
    } catch (error) {
      setFeedback({
        ok: false,
        text: error instanceof Error ? error.message : 'No fue posible registrar tu correo.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* Editorial Brand Manifesto */}
      <section id="historia" className="relative py-24 md:py-32 bg-[#0B4D5C] text-[#F6E8D4] border-t-4 border-[#C4512E]">
        <div className="max-w-[1440px] mx-auto px-5 md:px-10 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5">
            <img
              src="/assets/aistudio/yes_logo_cebcaf10.png"
              alt="YES — Want It, Own It."
              className="h-16 md:h-20 w-auto object-contain mb-8"
            />
            {tx('story.eyebrow', 'Nuestra historia') && (
              <p {...tAttr('story.eyebrow')} className="text-[12px] tracking-[0.18em] uppercase text-[#D9A21B] font-medium mb-4">
                {tx('story.eyebrow', 'Nuestra historia')}
              </p>
            )}
            {tx('story.title', 'Arte que puedes vestir. Identidad que permanece.') && (
              <h2 {...tAttr('story.title')} className="font-serif text-4xl md:text-5xl leading-[1.06] font-normal text-[#F6E8D4]">
                {tx('story.title', 'Arte que puedes vestir. Identidad que permanece.')}
              </h2>
            )}
          </div>

          <div className="lg:col-span-7 space-y-6 text-[15.5px] md:text-[17px] leading-[1.75] text-[#F6E8D4]/90 max-w-[60ch]">
            {tx('story.paragraph1', 'YES nace de la unión entre moda, creatividad y expresión personal. Cada diseño representa una idea, una inspiración y una forma diferente de interpretar el mundo.') && (
              <p {...tAttr('story.paragraph1')}>
                {tx('story.paragraph1', 'YES nace de la unión entre moda, creatividad y expresión personal. Cada diseño representa una idea, una inspiración y una forma diferente de interpretar el mundo.')}
              </p>
            )}
            {tx('story.paragraph2', 'No buscamos producir prendas comunes. Creamos piezas con identidad, ilustraciones originales y propuestas visuales que convierten la ropa en una expresión artística.') && (
              <p {...tAttr('story.paragraph2')}>
                {tx('story.paragraph2', 'No buscamos producir prendas comunes. Creamos piezas con identidad, ilustraciones originales y propuestas visuales que convierten la ropa en una expresión artística.')}
              </p>
            )}
            <div className="pt-4 flex flex-wrap items-center gap-6 border-t border-[#D9A21B]/45">
              {tx('story.slogan', 'YES — Want It, Own It.') && (
                <span {...tAttr('story.slogan')} className="font-serif text-2xl italic text-[#F6E8D4]">
                  {tx('story.slogan', 'YES — Want It, Own It.')}
                </span>
              )}
              {tx('story.cta', 'Crear una pieza propia') && (
                <button
                  type="button"
                  onClick={onOpenCustomizer}
                  {...tAttr('story.cta')}
                  className="text-[12px] tracking-[0.14em] uppercase text-[#D9A21B] border-b border-[#D9A21B] pb-1 hover:text-[#F6E8D4] hover:border-[#F6E8D4] transition-colors flex items-center gap-2 cursor-pointer"
                >
                  {tx('story.cta', 'Crear una pieza propia')}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Community Gallery & Newsletter */}
      <section className="py-20 md:py-28 bg-[#FFFFFF] border-b border-[#D8C1A3]">
        <div className="max-w-[1440px] mx-auto px-5 md:px-10 space-y-16">
          {/* Authorized Community Lookbook */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div>
                {tx('community.eyebrow', 'Comunidad YES') && (
                  <p {...tAttr('community.eyebrow')} className="text-[12px] tracking-[0.16em] uppercase text-[#0B4D5C] font-medium mb-2">
                    {tx('community.eyebrow', 'Comunidad YES')}
                  </p>
                )}
                {tx('community.title', 'Así se viste el archivo') && (
                  <h3 {...tAttr('community.title')} className="font-serif text-3xl md:text-4xl text-[#1A1A1A]">
                    {tx('community.title', 'Así se viste el archivo')}
                  </h3>
                )}
              </div>
              {tx('community.note', 'Fotografías publicadas con autorización') && (
                <span {...tAttr('community.note')} className="text-[11px] text-[#4F4438]">
                  {tx('community.note', 'Fotografías publicadas con autorización')}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5 md:gap-6">
              {community.map((photo) => (
                <figure key={photo.id} className="bg-[#FAF8F5] border border-[#D8C1A3] overflow-hidden flex flex-col">
                  <div className="aspect-[4/5] overflow-hidden bg-[#F2ECE3]">
                    <img
                      src={photo.imageUrl}
                      alt={photo.productName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top transition-transform duration-500 hover:scale-[1.03]"
                    />
                  </div>
                  <figcaption className="p-3.5 text-[12.5px] flex-1 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2 text-[#1A1A1A] font-medium">
                      <span className="truncate">{photo.authorHandle}</span>
                      <span className="text-[10.5px] font-mono text-[#0B4D5C] shrink-0">{photo.city}</span>
                    </div>
                    <p className="mt-1.5 text-[#4F4438] leading-[1.5] line-clamp-2">{photo.caption}</p>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>

          {/* Newsletter & Socials */}
          <div className="max-w-2xl mx-auto bg-[#FAF8F5] border border-[#D8C1A3] border-t-4 border-t-[#0B4D5C] p-7 md:p-10">
            {tx('newsletter.eyebrow', 'Lista privada de lanzamientos') && (
              <p {...tAttr('newsletter.eyebrow')} className="text-[11px] tracking-[0.16em] uppercase text-[#C4512E] font-medium mb-3">
                {tx('newsletter.eyebrow', 'Lista privada de lanzamientos')}
              </p>
            )}
            {tx('newsletter.title', 'Acceso anticipado a ediciones limitadas') && (
              <h3 {...tAttr('newsletter.title')} className="font-serif text-3xl text-[#1A1A1A] leading-tight">
                {tx('newsletter.title', 'Acceso anticipado a ediciones limitadas')}
              </h3>
            )}
            {tx('newsletter.description', 'Recibe avisos cuando abrimos nuevas colecciones cápsula, ilustraciones seriadas y experiencias de taller. Sin spam.') && (
              <p {...tAttr('newsletter.description')} className="mt-3 text-[14px] leading-[1.65] text-[#4F4438]">
                {tx('newsletter.description', 'Recibe avisos cuando abrimos nuevas colecciones cápsula, ilustraciones seriadas y experiencias de taller. Sin spam.')}
              </p>
            )}

            <form onSubmit={handleSubscribe} className="mt-6 space-y-3.5">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tx('newsletter.namePlaceholder', 'Tu nombre')}
                className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-4 py-3 text-[13px] text-[#1A1A1A] placeholder:text-[#6B5D4D] focus:outline-none focus:border-[#0B4D5C]"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={tx('newsletter.emailPlaceholder', 'tu@correo.com')}
                className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-4 py-3 text-[13px] text-[#1A1A1A] placeholder:text-[#6B5D4D] focus:outline-none focus:border-[#0B4D5C]"
              />
              <button
                type="submit"
                disabled={submitting}
                {...tAttr('forms.newsletterBtn')}
                className="w-full py-3.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.14em] uppercase font-medium hover:bg-[#083A45] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Registrando...' : tx('forms.newsletterBtn', 'Suscribirme')}
              </button>
            </form>

            {feedback && (
              <p
                className={`mt-4 text-[12.5px] flex items-start gap-2 ${
                  feedback.ok ? 'text-[#0B4D5C]' : 'text-[#C4512E]'
                }`}
              >
                {feedback.ok && <Check className="w-4 h-4 shrink-0 mt-0.5" />}
                <span>{feedback.text}</span>
              </p>
            )}

            <div className="mt-8 pt-6 border-t border-[#D8C1A3] space-y-3">
              {tx('newsletter.socialTitle', 'Conecta con el taller') && (
                <p {...tAttr('newsletter.socialTitle')} className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438]">
                  {tx('newsletter.socialTitle', 'Conecta con el taller')}
                </p>
              )}
              <div className="flex flex-wrap gap-3 text-[12.5px]">
                <a
                  href="https://instagram.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 border border-[#D8C1A3] bg-[#FFFFFF] text-[#1A1A1A] hover:border-[#0B4D5C] hover:text-[#0B4D5C] transition-colors flex items-center gap-2"
                >
                  <Instagram className="w-3.5 h-3.5" strokeWidth={1.6} />
                  Instagram
                </a>
                <a
                  href="https://tiktok.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 border border-[#D8C1A3] bg-[#FFFFFF] text-[#1A1A1A] hover:border-[#0B4D5C] hover:text-[#0B4D5C] transition-colors"
                >
                  TikTok
                </a>
                <a
                  href="https://wa.me/573000000000?text=Hola%20YES%2C%20quisiera%20atenci%C3%B3n%20sobre%20una%20prenda."
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 border border-[#0B4D5C] text-[#0B4D5C] hover:bg-[#0B4D5C] hover:text-[#F6E8D4] transition-colors flex items-center gap-2"
                >
                  <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.6} />
                  WhatsApp
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
