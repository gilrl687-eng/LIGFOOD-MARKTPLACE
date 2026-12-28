/* LIGFOOD — integração isolada com Google Maps para localização do cliente. */
(function () {
  "use strict";

  let carregamento = null;
  let geocoder = null;
  let classesMapa = null;

  function chaveConfigurada() {
    return String(window.LIGFOOD_GOOGLE_MAPS_API_KEY || "").trim();
  }

  async function carregar() {
    if (carregamento) return carregamento;
    carregamento = (async () => {
      const key = chaveConfigurada();
      if (!key) {
        throw new Error("A chave do Google Maps ainda não foi configurada no ambiente de testes.");
      }

      if (!window.google?.maps?.importLibrary) {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://maps.googleapis.com/maps/api/js?key=" +
            encodeURIComponent(key) + "&v=weekly&language=pt-BR&region=BR&loading=async";
          script.async = true;
          script.defer = true;
          script.onload = resolve;
          script.onerror = () => reject(new Error("Não foi possível carregar o Google Maps. Confira a chave e as APIs habilitadas."));
          document.head.appendChild(script);
        });
      }

      const [maps, geocoding] = await Promise.all([
        google.maps.importLibrary("maps"),
        google.maps.importLibrary("geocoding")
      ]);
      classesMapa = maps;
      geocoder = new geocoding.Geocoder();
      return true;
    })().catch(error => {
      carregamento = null;
      throw error;
    });
    return carregamento;
  }

  function componentes(result) {
    const parts = result?.address_components || [];
    const get = (...types) => {
      const item = parts.find(part => types.some(type => part.types.includes(type)));
      return item?.long_name || "";
    };
    const location = result?.geometry?.location;
    return {
      rua: get("route"),
      numero: get("street_number"),
      bairro: get("neighborhood", "sublocality_level_1", "sublocality"),
      cidade: get("locality", "postal_town", "administrative_area_level_2"),
      estado: get("administrative_area_level_1"),
      cep: get("postal_code"),
      pais: get("country"),
      latitude: location ? location.lat() : null,
      longitude: location ? location.lng() : null,
      endereco_formatado: result?.formatted_address || "",
      tipos: result?.types || [],
      place_id: result?.place_id || ""
    };
  }

  function guarulhosSP(item) {
    const cidade = String(item?.cidade || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const estado = String(item?.estado || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return cidade.includes("guarulhos") && (estado === "sao paulo" || estado === "sp");
  }

  async function geocodificarEndereco({ rua, numero, bairro }) {
    await carregar();
    const address = [rua, numero, bairro, "Guarulhos", "São Paulo", "Brasil"]
      .filter(Boolean).join(", ");
    const bounds = new google.maps.LatLngBounds(
      { lat: -23.60, lng: -46.60 },
      { lat: -23.30, lng: -46.30 }
    );
    const response = await geocoder.geocode({
      address,
      componentRestrictions: { country: "BR" },
      region: "BR",
      bounds
    });
    const results = (response.results || []).map(result => ({
      original: result,
      ...componentes(result)
    })).filter(item =>
      Number.isFinite(item.latitude) &&
      Number.isFinite(item.longitude) &&
      item.latitude >= -23.60 && item.latitude <= -23.30 &&
      item.longitude >= -46.60 && item.longitude <= -46.30 &&
      guarulhosSP(item)
    );

    const normalizar = value => String(value || "").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
    const limparRua = value => normalizar(value)
      .replace(/^(rua|r|avenida|av|travessa|tv|estrada|rodovia|alameda)\s+/, "");
    const ruaInformada = limparRua(rua);
    const numeroInformado = normalizar(numero).replace(/[^a-z0-9]/g, "");
    const exato = results.find(item =>
      limparRua(item.rua) === ruaInformada &&
      normalizar(item.numero).replace(/[^a-z0-9]/g, "") === numeroInformado
    );
    const somenteRua = results.find(item =>
      limparRua(item.rua) === ruaInformada && !item.numero
    );
    return { exato: exato || null, somenteRua: somenteRua || null, resultados: results };
  }

  async function geocodificarPonto({ lat, lng }) {
    await carregar();
    const response = await geocoder.geocode({
      location: { lat: Number(lat), lng: Number(lng) },
      region: "BR",
      language: "pt-BR"
    });
    const results = (response.results || []).map(result => ({
      original: result,
      ...componentes(result)
    })).filter(guarulhosSP);
    return results.find(item => item.rua) || results[0] || null;
  }

  let mapaCliente = null;
  let marcadorCliente = null;
  let callbackMovimento = null;

  async function criarMapa(elemento, { lat, lng, onMove }) {
    await carregar();
    callbackMovimento = onMove;
    if (!mapaCliente) {
      mapaCliente = new classesMapa.Map(elemento, {
        center: { lat: Number(lat), lng: Number(lng) },
        zoom: 18,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        zoomControl: true,
        clickableIcons: false,
        gestureHandling: "greedy"
      });
      marcadorCliente = new google.maps.Marker({
        map: mapaCliente,
        position: { lat: Number(lat), lng: Number(lng) },
        draggable: true,
        title: "Ponto de entrega"
      });
      marcadorCliente.addListener("dragend", () => {
        const point = marcadorCliente.getPosition();
        if (point && callbackMovimento) callbackMovimento(point.lat(), point.lng());
      });
      mapaCliente.addListener("click", event => {
        if (!event.latLng) return;
        marcadorCliente.setPosition(event.latLng);
        if (callbackMovimento) callbackMovimento(event.latLng.lat(), event.latLng.lng());
      });
    } else {
      const point = { lat: Number(lat), lng: Number(lng) };
      mapaCliente.setCenter(point);
      marcadorCliente.setPosition(point);
    }
    return {
      map: mapaCliente,
      marker: marcadorCliente,
      setPosition(nextLat, nextLng) {
        const point = { lat: Number(nextLat), lng: Number(nextLng) };
        mapaCliente.setCenter(point);
        marcadorCliente.setPosition(point);
      },
      refresh() {
        google.maps.event.trigger(mapaCliente, "resize");
        mapaCliente.setCenter(marcadorCliente.getPosition());
      }
    };
  }

  window.LIGFOODGoogleMaps = {
    carregar,
    geocodificarEndereco,
    geocodificarPonto,
    criarMapa
  };
})();
