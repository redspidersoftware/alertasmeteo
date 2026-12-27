import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export const Landing3D = () => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Escena Three.js
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a2e);

    // Cámara
    const width = containerRef.current!.clientWidth;
    const height = containerRef.current!.clientHeight;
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

    // Luz ambiental
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambientLight);

    // Luz direccional
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(10, 10, 10);
    scene.add(directionalLight);

    // Nubes esferas
    const cloudGeometry = new THREE.SphereGeometry(8, 32, 32);
    const cloudMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
    const cloud1 = new THREE.Mesh(cloudGeometry, cloudMaterial);
    cloud1.position.set(-15, 10, -5);
    scene.add(cloud1);
    const cloud2 = new THREE.Mesh(cloudGeometry, cloudMaterial);
    cloud2.position.set(15, -10, 5);
    scene.add(cloud2);
    const cloud3 = new THREE.Mesh(cloudGeometry, cloudMaterial);
    cloud3.position.set(0, 20, 10);
    scene.add(cloud3);

    // Planeta esfera
    const planetGeometry = new THREE.SphereGeometry(3, 32, 32);
    const planetMaterial = new THREE.MeshStandardMaterial({
      color: 0x2a4b8c,
      transparent: true,
      opacity: 0.9,
    });
    const planet = new THREE.Mesh(planetGeometry, planetMaterial);
    scene.add(planet);

    // Anillos decorativos
    const ringGeometry = new THREE.TorusGeometry(5, 0.5, 16, 64);
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0x00ffff,
      transparent: true,
      opacity: 0.1,
    });
    const ring1 = new THREE.Mesh(ringGeometry, ringMaterial);
    ring1.position.z = 8;
    ring1.rotation.x = Math.PI / 4;
    scene.add(ring1);
    const ring2 = new THREE.Mesh(ringGeometry, ringMaterial);
    ring2.position.z = -8;
    ring2.rotation.x = -Math.PI / 4;
    scene.add(ring2);

    // Partículas
    const particleCount = 500;
    const particleGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    const particleSizes = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      const radius = 20 + Math.random() * 20;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      particlePositions[i3] = radius * Math.sin(phi) * Math.cos(theta);
      particlePositions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      particlePositions[i3 + 2] = radius * Math.cos(phi);
      particleSizes[i] = Math.random() * 2 + 0.5;
    }

    particleGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(particlePositions, 3)
    );
    const particleMaterial = new THREE.PointsMaterial({
      color: 0x00ffef,
      size: 0.1,
      transparent: true,
      opacity: 0.5,
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    // Animación
    const clock = new THREE.Clock();

    const animate = () => {
      requestAnimationFrame(animate);

      const elapsed = clock.getElapsedTime();

      // Rotación de nubes
      cloud1.rotation.y = -0.02 * elapsed;
      cloud2.rotation.y = 0.01 * elapsed;
      cloud3.rotation.y = -0.015 * elapsed;

      // Rotación planeta
      planet.rotation.y = 0.01 * elapsed;

      // Rotación anillos
      ring1.rotation.y = -0.005 * elapsed;
      ring2.rotation.y = 0.005 * elapsed;

      // Oscilación de partículas
      particles.rotation.y = 0.001 * elapsed;

      renderer.render(scene, camera);
    };

    animate();

    // Redimensionamiento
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
      }}
    />
  );
};