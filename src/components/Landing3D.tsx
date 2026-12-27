import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export const Landing3D = () => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Escena Three.js
    const scene = new THREE.Scene();
    // Fondo usando el color de marca principal del proyecto
    scene.background = new THREE.Color(0x0a0a2e);

    // Cámara
    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;
    const camera = new THREE.PerspectiveCamera(
      75,
      width / height,
      0.1,
      1000
    );
    camera.position.z = 50;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    containerRef.current.appendChild(renderer.domElement);

    // Luz ambiental - usamos el color de marca del proyecto
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
    scene.add(ambientLight);

    // Luz direccional - tono que combine con la marca
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.6);
    directionalLight.position.set(10, 10, 10);
    scene.add(directionalLight);

    // Nubes decorativas - estilo "auth-cloud" coherente con el diseño
    const cloudGeometry = new THREE.SphereGeometry(6, 24, 24);
    // Usar gradientes que combinen con la marca #003f87
    const createCloudMaterial = (hueShift: number) => new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xffffff).offsetHSL(hueShift, 0.1, 0.5),
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });

    const cloud1 = new THREE.Mesh(cloudGeometry, createCloudMaterial(-0.02));
    cloud1.position.set(-12, 8, -3);
    scene.add(cloud1);

    const cloud2 = new THREE.Mesh(cloudGeometry, createCloudMaterial(0.02));
    cloud2.position.set(12, -8, 4);
    scene.add(cloud2);

    const cloud3 = new THREE.Mesh(cloudGeometry, createCloudMaterial(-0.01));
    cloud3.position.set(0, 16, 6);
    scene.add(cloud3);

    // Esfera planeta central - usando colores de la marca
    const planetGeometry = new THREE.SphereGeometry(2.5, 24, 24);
    // Crear un material que combine azules y profundos
    const planetMaterial = new THREE.MeshStandardMaterial({
      color: 0x2a4b8c, // Azul profundo compatible con --brand: #003f87
      transparent: true,
      opacity: 0.85,
    });
    const planet = new THREE.Mesh(planetGeometry, planetMaterial);
    scene.add(planet);

    // Anillos decorativos con el estilo del proyecto
    const ringGeometry = new THREE.TorusGeometry(4, 0.3, 12, 32);
    // Material con el azul de marca y transparencia
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0x00ffff,
      transparent: true,
      opacity: 0.08,
    });
    const ring1 = new THREE.Mesh(ringGeometry, ringMaterial);
    ring1.position.z = 6;
    ring1.rotation.x = Math.PI / 3;
    scene.add(ring1);

    const ring2 = new THREE.Mesh(ringGeometry, ringMaterial);
    ring2.position.z = -6;
    ring2.rotation.x = -Math.PI / 3;
    scene.add(ring2);

    // Partículas sutiles - tono que respete la marca
    const particleCount = 300;
    const particleGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    const particleSizes = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      const radius = 12 + Math.random() * 12;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      particlePositions[i3] = radius * Math.sin(phi) * Math.cos(theta);
      particlePositions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      particlePositions[i3 + 2] = radius * Math.cos(phi);
      particleSizes[i] = Math.random() * 1 + 0.3;
    }

    particleGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(particlePositions, 3)
    );
    const particleMaterial = new THREE.PointsMaterial({
      color: 0x00ffef,
      size: 0.08,
      transparent: true,
      opacity: 0.4,
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    // Animación coherente con el ritmo del proyecto
    const clock = new THREE.Clock();

    const animate = () => {
      requestAnimationFrame(animate);

      const elapsed = clock.getElapsedTime();

      // Rotación suave y constante
      cloud1.rotation.y = -0.01 * elapsed;
      cloud2.rotation.y = 0.008 * elapsed;
      cloud3.rotation.y = -0.012 * elapsed;

      planet.rotation.y = 0.008 * elapsed;

      ring1.rotation.y = -0.003 * elapsed;
      ring2.rotation.y = 0.003 * elapsed;

      particles.rotation.y = 0.0005 * elapsed;

      renderer.render(scene, camera);
    };

    animate();

    // Redimensionamiento responsivo
    const onResize = () => {
      const width = containerRef.current!.clientWidth;
      const height = containerRef.current!.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    window.addEventListener('resize', onResize);

    // Limpieza
    return () => {
      window.removeEventListener('resize', onResize);
      containerRef.current!.removeChild(renderer.domElement);
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100vh',
        overflow: 'hidden',
        position: 'relative',
        // Usar fondo coherente con el modo claro/oscuro del proyecto
        backgroundColor: 'var(--bg)',
      }}
    />
  );
};