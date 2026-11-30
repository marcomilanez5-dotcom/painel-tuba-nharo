import { Component, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js'
import { ArrowLeft, Camera, Upload, RotateCcw, Shirt, AlertTriangle } from 'lucide-react'

const MODELS = [
  { id: 'camiseta', label: '👕 Camiseta', path: '/shirt_baked.glb' },
  { id: 'moletom', label: '🧥 Moletom Canguru', path: '/models/hoodie.glb' },
  { id: 'jaqueta', label: '🧥 Jaqueta com Zíper', path: '/models/jaqueta.glb' },
  { id: 'calca', label: '👖 Calça', path: '/models/calca.glb' },
]

const FABRIC_COLORS = [
  { label: 'Azul AAAMCTN', value: '#0c1b2e' },
  { label: 'Preto', value: '#111111' },
  { label: 'Branco', value: '#f3f4f6' },
  { label: 'Cinza', value: '#8a8f98' },
]

const QUICK_POS = {
  peito_esquerdo: { label: 'Peito Esquerdo (Minimalista)', x: -0.18, y: 0.18, rot: 0, scale: 0.18, side: 'front' },
  peito_centro: { label: 'Centro do Peito', x: 0, y: 0.08, rot: 0, scale: 0.35, side: 'front' },
  costas: { label: 'Costas', x: 0, y: 0.08, rot: 0, scale: 0.35, side: 'back' },
}

class EstudioErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, message: '' }
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Erro inesperado no Estúdio 3D.' }
  }
  componentDidCatch(error) { console.error('[Estudio3D]', error) }
  render() {
    if (this.state.hasError) {
      return (
        <div className="panel p-6 border-danger/35 bg-danger/5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="text-danger shrink-0 mt-0.5" size={20} />
            <div>
              <h2 className="text-[16px] font-bold text-bone">Não foi possível carregar o visualizador 3D</h2>
              <p className="text-[12px] text-muted mt-1">{this.state.message}</p>
              <button type="button" onClick={() => this.setState({ hasError: false, message: '' })} className="press mt-3 border border-line px-3 py-2 text-[12px] text-muted hover:text-bone">Tentar novamente</button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function Slider({ label, value, min, max, step, onChange, suffix = '' }) {
  const digits = step < 1 ? 2 : 0
  return (
    <label className="block">
      <div className="mb-1 flex items-center justify-between text-[11px] text-muted">
        <span>{label}</span>
        <span className="tnum text-bone">{Number(value).toFixed(digits)}{suffix}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#38b6ff]" />
    </label>
  )
}

function Estudio3DInner() {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)
  const threeRef = useRef(null)
  const fileRef = useRef(null)

  const [modelId, setModelId] = useState('camiseta')
  const [color, setColor] = useState('#0c1b2e')
  const [logoUrl, setLogoUrl] = useState('/brasao.jpg')
  const [uploadedName, setUploadedName] = useState('Brasão oficial')
  const [preset, setPreset] = useState('peito_centro')
  const [x, setX] = useState(0)
  const [y, setY] = useState(0.08)
  const [scale, setScale] = useState(0.35)
  const [rot, setRot] = useState(0)
  const [renderError, setRenderError] = useState('')
  const [loadingModel, setLoadingModel] = useState(true)

  const decalParams = useRef({ x: 0, y: 0.08, scale: 0.35, rot: 0, side: 'front', logoUrl: '/brasao.jpg' })
  decalParams.current = { x, y, scale, rot, side: QUICK_POS[preset]?.side || 'front', logoUrl }

  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return

    let disposed = false
    let raf = 0
    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: false })
    } catch {
      setRenderError('WebGL não disponível neste navegador/dispositivo.')
      setLoadingModel(false)
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(wrap.clientWidth, wrap.clientHeight, false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.setClearColor('#060d17', 1)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#060d17')

    const camera = new THREE.PerspectiveCamera(35, wrap.clientWidth / wrap.clientHeight, 0.1, 100)
    camera.position.set(0, 0.4, 3.6)

    const controls = new OrbitControls(camera, canvas)
    controls.enablePan = false
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.minDistance = 1.8
    controls.maxDistance = 8
    controls.minPolarAngle = 0.6
    controls.maxPolarAngle = 2.3
    controls.target.set(0, 0.2, 0)
    controls.update()

    scene.add(new THREE.AmbientLight(0xffffff, 0.72))
    const key = new THREE.DirectionalLight(0xffffff, 1.45)
    key.position.set(3.5, 5, 4)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.camera.near = 0.5
    key.shadow.camera.far = 20
    key.shadow.camera.left = -3
    key.shadow.camera.right = 3
    key.shadow.camera.top = 3
    key.shadow.camera.bottom = -3
    key.shadow.bias = -0.0002
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xffffff, 0.5)
    fill.position.set(-4, 2.5, -3)
    scene.add(fill)
    const rim = new THREE.DirectionalLight(0x38b6ff, 0.18)
    rim.position.set(-2, 2, -5)
    scene.add(rim)

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.16 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -1.3
    floor.receiveShadow = true
    scene.add(floor)

    const modelGroup = new THREE.Group()
    scene.add(modelGroup)

    const fabricMat = new THREE.MeshStandardMaterial({ color: '#0c1b2e', roughness: 0.6, metalness: 0.02 })
    const decalMat = new THREE.MeshStandardMaterial({
      transparent: true, depthTest: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.9, metalness: 0, opacity: 1,
    })

    let decalMesh = null
    let currentTexture = null
    let textureReqId = 0
    let modelReqId = 0
    let decalTarget = null
    let modelBounds = { center: new THREE.Vector3(), size: new THREE.Vector3(1, 1, 1) }

    const removeDecal = () => {
      if (decalMesh) {
        modelGroup.remove(decalMesh)
        decalMesh.geometry?.dispose()
        decalMesh = null
      }
    }

    const clearModel = () => {
      removeDecal()
      decalTarget = null
      const toRemove = [...modelGroup.children]
      for (const obj of toRemove) {
        modelGroup.remove(obj)
        obj.traverse((n) => { if (n.geometry) n.geometry.dispose() })
      }
    }

    const getDecalDepth = () => Math.max(modelBounds.size.z * 0.6, 0.15)

    const applyDecal = (url, params) => {
      if (!decalTarget || !url) return
      const reqId = ++textureReqId
      const loader = new THREE.TextureLoader()
      loader.load(
        url,
        (tex) => {
          if (disposed || reqId !== textureReqId) { tex.dispose(); return }
          if (currentTexture) currentTexture.dispose()
          currentTexture = tex
          tex.colorSpace = THREE.SRGBColorSpace
          tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy?.() || 1, 8)
          tex.needsUpdate = true
          decalMat.map = tex
          decalMat.needsUpdate = true
          removeDecal()
          try {
            const isBack = params.side === 'back'
            const zFace = modelBounds.center.z + (isBack ? -1 : 1) * (modelBounds.size.z / 2 + 0.01)
            const pos = new THREE.Vector3(modelBounds.center.x + params.x, modelBounds.center.y + params.y, zFace)
            const euler = new THREE.Euler(0, isBack ? Math.PI : 0, (params.rot * Math.PI) / 180)
            const s = params.scale
            const geom = new DecalGeometry(decalTarget, pos, euler, new THREE.Vector3(s, s, getDecalDepth()))
            decalMesh = new THREE.Mesh(geom, decalMat)
            decalMesh.renderOrder = 10
            modelGroup.add(decalMesh)
          } catch (err) {
            console.warn('[Estudio3D] Decal falhou, mantendo peça sem estampa.', err)
            removeDecal()
          }
        },
        undefined,
        () => { if (!disposed && reqId === textureReqId) removeDecal() }
      )
    }

    const frameModel = () => {
      const c = modelBounds.center
      const camDist = Math.max(modelBounds.size.y, modelBounds.size.x) * 2.2 || 3.6
      camera.position.set(c.x, c.y + modelBounds.size.y * 0.1, c.z + camDist)
      controls.target.set(c.x, c.y, c.z)
      controls.minDistance = camDist * 0.55
      controls.maxDistance = camDist * 2.2
      controls.update()
    }

    const gltfLoader = new GLTFLoader()
    const loadModel = (path) => {
      const reqId = ++modelReqId
      setLoadingModel(true)
      setRenderError('')
      clearModel()
      gltfLoader.load(
        path,
        (gltf) => {
          if (disposed || reqId !== modelReqId) return
          const root = gltf.scene || gltf.scenes?.[0]
          if (!root) { setRenderError('Modelo 3D inválido.'); setLoadingModel(false); return }

          const box = new THREE.Box3().setFromObject(root)
          const size = box.getSize(new THREE.Vector3())
          const center = box.getCenter(new THREE.Vector3())
          const maxDim = Math.max(size.x, size.y, size.z) || 1
          const scaleFactor = 2.4 / maxDim
          root.scale.setScalar(scaleFactor)
          root.position.sub(center.multiplyScalar(scaleFactor))
          const box2 = new THREE.Box3().setFromObject(root)
          const center2 = box2.getCenter(new THREE.Vector3())
          root.position.y -= center2.y - 0.1

          let bestMesh = null
          let bestScore = -1
          root.traverse((obj) => {
            if (!obj.isMesh) return
            obj.castShadow = true
            obj.receiveShadow = true
            obj.material = fabricMat
            const b = new THREE.Box3().setFromObject(obj)
            const sz = b.getSize(new THREE.Vector3())
            const score = sz.x * sz.y * sz.z
            if (score > bestScore) { bestScore = score; bestMesh = obj }
          })

          modelGroup.add(root)
          const finalBox = new THREE.Box3().setFromObject(root)
          modelBounds = { center: finalBox.getCenter(new THREE.Vector3()), size: finalBox.getSize(new THREE.Vector3()) }
          decalTarget = bestMesh
          floor.position.y = finalBox.min.y - 0.02
          frameModel()
          setLoadingModel(false)
          applyDecal(decalParams.current.logoUrl, decalParams.current)
        },
        undefined,
        (err) => {
          if (disposed || reqId !== modelReqId) return
          console.error('[Estudio3D] Falha ao carregar modelo', path, err)
          setRenderError(`Não foi possível carregar o modelo 3D (${path}).`)
          setLoadingModel(false)
        }
      )
    }

    const onResize = () => {
      if (!wrap || disposed) return
      const w = wrap.clientWidth; const h = wrap.clientHeight
      if (w <= 0 || h <= 0) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
    }
    const ro = new ResizeObserver(onResize)
    ro.observe(wrap)
    window.addEventListener('resize', onResize)

    const animate = () => {
      if (disposed) return
      controls.update()
      renderer.render(scene, camera)
      raf = requestAnimationFrame(animate)
    }
    animate()

    threeRef.current = {
      renderer, scene, camera, controls, fabricMat, loadModel, applyDecal, removeDecal,
      getCanvas: () => canvas,
      resetCamera: frameModel,
      dispose: () => {
        disposed = true
        cancelAnimationFrame(raf)
        ro.disconnect()
        window.removeEventListener('resize', onResize)
        clearModel()
        if (currentTexture) currentTexture.dispose()
        decalMat.dispose()
        fabricMat.dispose()
        scene.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose()
          if (obj.material) {
            if (Array.isArray(obj.material)) obj.material.forEach((m) => { if (m !== fabricMat && m !== decalMat) m.dispose() })
            else if (obj.material !== fabricMat && obj.material !== decalMat) obj.material.dispose()
          }
        })
        controls.dispose()
        renderer.dispose()
      },
    }

    onResize()
    loadModel(MODELS.find((m) => m.id === modelId)?.path || '/shirt_baked.glb')

    return () => { threeRef.current?.dispose(); threeRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const t = threeRef.current
    if (!t?.fabricMat) return
    t.fabricMat.color.set(color)
    t.fabricMat.needsUpdate = true
  }, [color])

  useEffect(() => {
    const t = threeRef.current
    if (!t?.loadModel) return
    const path = MODELS.find((m) => m.id === modelId)?.path
    if (path) t.loadModel(path)
  }, [modelId])

  useEffect(() => {
    const t = threeRef.current
    if (!t?.applyDecal) return
    t.applyDecal(logoUrl, { x, y, scale, rot, side: preset === 'costas' ? 'back' : 'front' })
  }, [logoUrl, x, y, scale, rot, preset])

  useEffect(() => () => { if (logoUrl.startsWith('blob:')) URL.revokeObjectURL(logoUrl) }, [logoUrl])

  const aplicarPreset = (key) => {
    const p = QUICK_POS[key]
    if (!p) return
    setPreset(key); setX(p.x); setY(p.y); setScale(p.scale); setRot(p.rot)
  }

  const onUpload = (file) => {
    if (!file) return
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type) && !/\.(png|jpe?g|webp)$/i.test(file.name)) return
    const url = URL.createObjectURL(file)
    setLogoUrl((prev) => { if (prev.startsWith('blob:')) URL.revokeObjectURL(prev); return url })
    setUploadedName(file.name)
  }

  const baixarMockup = () => {
    const canvas = threeRef.current?.getCanvas?.() || canvasRef.current
    if (!canvas) return
    try {
      const link = document.createElement('a')
      link.download = `mockup-aaamctn-${Date.now()}.png`
      link.href = canvas.toDataURL('image/png')
      link.click()
    } catch (err) { console.error('[Estudio3D] Falha ao exportar PNG', err) }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link to="/admin/d/produtos" className="press text-[12px] text-muted hover:text-brand inline-flex items-center gap-1.5 mb-2">
            <ArrowLeft size={14} /> Voltar para Catálogo de Produtos
          </Link>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · produtos</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Shirt size={26} className="text-brand" /> Estúdio 3D de Mockups
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Visualize estampas em tempo real nos modelos oficiais 3D da Atlética.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => threeRef.current?.resetCamera?.()} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><RotateCcw size={14} /> Resetar Câmera</button>
          <button type="button" onClick={baixarMockup} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Camera size={14} /> 📸 Baixar Foto do Mockup</button>
        </div>
      </header>

      {renderError && <div className="border border-danger/35 bg-danger/10 px-3 py-2.5 text-[12px] text-danger">{renderError}</div>}

      <div className="grid gap-5 xl:grid-cols-12">
        <section className="xl:col-span-7 panel p-3 sm:p-4">
          <div ref={wrapRef} className="h-[420px] sm:h-[560px] w-full bg-[#060d17] border border-line/60 relative overflow-hidden">
            <canvas ref={canvasRef} className="block w-full h-full" />
            {loadingModel && !renderError && (
              <div className="absolute inset-0 grid place-items-center text-[12px] text-muted bg-[#060d17]/70">Carregando modelo 3D...</div>
            )}
            <div className="absolute bottom-3 left-3 text-[10px] text-muted bg-ink/70 border border-line/50 px-2 py-1 pointer-events-none">Arraste para girar 360° · Scroll para zoom</div>
          </div>
        </section>

        <aside className="xl:col-span-5 space-y-4">
          <section className="panel p-4 sm:p-5 space-y-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand mb-2">Peça</p>
              <div className="grid grid-cols-2 gap-2">
                {MODELS.map((m) => (
                  <button key={m.id} type="button" onClick={() => setModelId(m.id)} className={`press border px-3 py-2 text-[11px] font-semibold text-left ${modelId === m.id ? 'border-brand text-brand bg-brand/10' : 'border-line text-muted hover:text-bone'}`}>
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-line/60 pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand mb-2">Cor do Tecido</p>
              <div className="flex flex-wrap gap-2">
                {FABRIC_COLORS.map((c) => (
                  <button key={c.value} type="button" onClick={() => setColor(c.value)} className={`press border px-3 py-2 text-[11px] font-semibold inline-flex items-center gap-2 ${color.toLowerCase() === c.value.toLowerCase() ? 'border-brand text-brand bg-brand/10' : 'border-line text-muted hover:text-bone'}`}>
                    <span className="size-4 border border-line/70" style={{ backgroundColor: c.value }} /> {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-line/60 pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand mb-2">Upload de Estampa</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { setLogoUrl('/brasao.jpg'); setUploadedName('Brasão oficial') }} className="press border border-line px-3 py-2 text-[11px] text-muted hover:text-bone">Usar Brasão (/brasao.jpg)</button>
                <button type="button" onClick={() => fileRef.current?.click()} className="press border border-brand/35 bg-brand/5 px-3 py-2 text-[11px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-1.5"><Upload size={13} /> Enviar PNG/JPG</button>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onUpload(e.target.files?.[0])} />
              </div>
              <p className="mt-2 text-[11px] text-muted truncate">Arquivo: <span className="text-bone">{uploadedName}</span></p>
            </div>

            <div className="border-t border-line/60 pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand mb-2">Posição rápida</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3 gap-2">
                {Object.entries(QUICK_POS).map(([key, p]) => (
                  <button key={key} type="button" onClick={() => aplicarPreset(key)} className={`press border px-2.5 py-2 text-[11px] font-medium text-left ${preset === key ? 'border-brand text-brand bg-brand/10' : 'border-line text-muted hover:text-bone'}`}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-line/60 pt-4 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">Ajuste fino</p>
              <Slider label="Posição X (horizontal)" value={x} min={-0.6} max={0.6} step={0.01} onChange={setX} />
              <Slider label="Posição Y (vertical)" value={y} min={-0.8} max={0.8} step={0.01} onChange={setY} />
              <Slider label="Escala / Tamanho da Logo" value={scale} min={0.05} max={0.8} step={0.01} onChange={setScale} />
              <Slider label="Rotação" value={rot} min={-180} max={180} step={1} onChange={setRot} suffix="°" />
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}

export default function Estudio3D() {
  return (
    <EstudioErrorBoundary>
      <Estudio3DInner />
    </EstudioErrorBoundary>
  )
}
