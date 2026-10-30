import { Link } from 'react-router-dom'
import { Footer } from '../components/Footer'
import { Header } from '../components/Header'
import { footer, site } from '../content'
import styles from './PrivacyPage.module.css'

const UPDATED = '16 de octubre de 2026'

export function PrivacyPage() {
  return (
    <>
      <Header />
      <main className={styles.main}>
        <article className={styles.doc}>
          <p className={styles.kicker}>Legal · Chile</p>
          <h1>Política de privacidad</h1>
          <p className={styles.lead}>
            Cómo {site.name} trata datos personales conforme a la Ley N° 21.719 y la Ley N° 19.628.
            Actualizado: {UPDATED}.
          </p>

          <h2>1. Responsable</h2>
          <p>
            El responsable del tratamiento es <strong>{site.shortName}</strong> (Dojo Isshin Akira
            Temuco). Contacto de privacidad:{' '}
            <a href={`mailto:${footer.email}`}>{footer.email}</a>.
          </p>

          <h2>2. Qué datos tratamos</h2>
          <ul>
            <li>Datos de contacto que nos envías por WhatsApp, teléfono o correo (nombre, número, mensaje).</li>
            <li>Cuenta de administración del sitio (correo y contraseña hasheada) para publicar noticias.</li>
            <li>
              Conteos agregados de páginas visitadas, clics y país/región aproximados si aceptas analítica. El panel no guarda IP ni identificadores personales para estas métricas.
            </li>
            <li>Cookies/sesión técnicas del panel admin.</li>
            <li>
              Registro de accesos al sitio: dirección IP, fecha y hora, página visitada, navegador y
              país aproximado, para seguridad y para detectar abusos.
            </li>
          </ul>
          <p>
            No operamos una ficha de alumnos en este sitio web público. Los datos de alumnos de la
            escuela, si se gestionan en otras herramientas (p. ej. Dojirapp), se rigen por la
            política de esa plataforma y por las instrucciones del dojo.
          </p>

          <h2>3. Finalidades y bases</h2>
          <ul>
            <li>
              <strong>Consentimiento / relación precontractual:</strong> responder consultas y agendar
              clases de prueba.
            </li>
            <li>
              <strong>Ejecución del servicio:</strong> administrar el sitio y publicar contenidos.
            </li>
            <li>
              <strong>Interés legítimo / seguridad:</strong> proteger el panel admin y el sitio.
            </li>
            <li>
              <strong>Consentimiento:</strong> analítica no esencial.
            </li>
          </ul>

          <h2>4. Menores</h2>
          <p>
            Ofrecemos clases a niños y jóvenes. Las consultas sobre menores deben hacerlas padres,
            madres o tutores. No dirigimos publicidad conductual a niños.
          </p>

          <h2>5. Uso de imagen de alumnos</h2>
          <p>
            Publicamos fotos o videos de alumnos en este sitio y en nuestras redes solo si el
            alumno (o su padre, madre o tutor/a, si es menor de edad) autorizó la publicación de su
            imagen. Registramos esa autorización, y también la negativa, en{' '}
            <a href="https://dojirapp.cl/autorizaciones" target="_blank" rel="noreferrer">
              Dojirapp
            </a>{' '}
            o en un formulario firmado.
          </p>
          <ul>
            <li>No publicamos datos que permitan ubicar al alumno (colegio, domicilio, contacto).</li>
            <li>En menores evitamos nombrar o etiquetar sin necesidad.</li>
            <li>
              Puedes revocar la autorización cuando quieras escribiendo a{' '}
              <a href={`mailto:${footer.email}`}>{footer.email}</a> o desde Dojirapp. Retiraremos
              el material que controlamos en un plazo objetivo de 10 días hábiles.
            </li>
          </ul>

          <h2>6. Encargados y transferencias</h2>
          <p>
            El sitio se aloja en infraestructura contratada por el dojo. Cloudflare (Estados Unidos)
            está delante del sitio para cifrar la conexión y bloquear ataques; ve la dirección IP y
            las páginas visitadas, y no instala cookies. Si aceptas Google Analytics,
            Google puede tratar datos en el extranjero bajo sus términos y las salvaguardas
            aplicables. Usamos YouTube en modo <code>youtube-nocookie</code> cuando es posible.
          </p>

          <h2>7. Conservación</h2>
          <p>
            Mensajes de contacto: el tiempo necesario para responder y dar seguimiento (hasta 24
            meses). Cuentas admin: mientras el servicio esté activo. Registro de accesos: 30 días,
            con borrado automático. Métricas agregadas de navegación y ubicación aproximada: 90 días; Google Analytics, si está habilitado, según su configuración.
          </p>

          <h2>8. Derechos (ARCO+)</h2>
          <p>
            Puedes solicitar acceso, rectificación, cancelación, oposición, portabilidad y
            limitación escribiendo a <a href={`mailto:${footer.email}`}>{footer.email}</a>.
            Responderemos en un plazo máximo de 30 días corridos. También puedes reclamar ante la
            Agencia de Protección de Datos Personales cuando opere, o ante tribunales competentes.
          </p>

          <h2>9. Cookies</h2>
          <p>
            Esenciales para el admin. Analítica solo con tu aceptación en el aviso del sitio. Puedes
            cambiar de opinión borrando los datos del sitio en tu navegador.
          </p>

          <p className={styles.back}>
            <Link to="/">Volver al inicio</Link>
          </p>
        </article>
      </main>
      <Footer />
    </>
  )
}
