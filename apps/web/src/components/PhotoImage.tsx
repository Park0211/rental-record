import { useEffect, useState } from "react";
import { photoBlob, errorMessage } from "../api/client";
import { Modal } from './Modal';
import s from '../styles/App.module.css';

export function PhotoImage({
    photoId,
    alt,
    sharedToken,
    variant = 'preview',
    onReady,
    onFailure,
    zoom = true,
} : {
    photoId: string;
    alt: string;
    sharedToken?: string;
    variant?: 'preview' | 'full';
    onReady?: (id: string) => void;
    onFailure?: (id: string) => void;
    zoom?: boolean;
}) {
    const [url, setUrl] = useState('');
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [expanded, setExpanded] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        let objectUrl = '';
        setUrl('');
        setError('');
        const path = sharedToken
          ? `/shared/${encodeURIComponent(sharedToken)}/photos/${photoId}?variant=${variant}`
          : `/photos/${photoId}/content?variant=${variant}`;
        void photoBlob(path, Boolean(sharedToken), controller.signal)
          .then((blob) => {
            if (controller.signal.aborted) return;
            objectUrl = URL.createObjectURL(blob);
            setUrl(objectUrl);
          })
          .catch((reason) => {
            if (!controller.signal.aborted) {
                setError(errorMessage(reason));
                onFailure?.(photoId);
            }
          });
          return () => {
            controller.abort();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
          };
    }, [photoId, sharedToken, variant, attempt]);
    if (error)
        return (
            <div className={s.photoError}>
                <p>{error}</p>
                <button
                    className={s.textButton}
                    type="button"
                    onClick={() => setAttempt((value) => value + 1)}
            >
                Retry photo
            </button>
            </div>
    );
    if (!url)
        return (
            <div className={s.photoPlaceholder} role="status">
                Loading photo…
            </div>
        );
    const image = (
        <img
            src={url}
            alt={alt}
            loading="eager"
            onLoad={() => onReady?.(photoId)}
            onError={() => {
                setError('This photo could not be displayed.');
                onFailure?.(photoId);
            }}
        />
    );
    return (
        <>
          {zoom ? (
            <button
               type="button"
               className={s.photoButton}
               onClick={() => setExpanded(true)}
               aria-label={`Enlarge ${alt}`}
            >
                {image}
            </button>
          ) : (
            image
          )}
          {expanded && (
            <Modal title="Photo" onClose={() => setExpanded(false)}>
                <div className={s.largePhoto}>
                    <PhotoImage
                      photoId={photoId}
                      alt={alt}
                      sharedToken={sharedToken}
                      variant="full"
                      zoom={false}
                />
                </div>
            </Modal>
          )}
        </>
    );
}